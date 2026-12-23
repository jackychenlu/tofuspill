# Asks Godot's own text engine to lay out every case, so its answer can be compared with ours.
# godot --headless --path test/godot -s measure.gd -- cases.json answers.json
extends SceneTree

# Label trims spaces at both ends of a wrapped line by default.
const TRIM := TextServer.BREAK_TRIM_START_EDGE_SPACES | TextServer.BREAK_TRIM_END_EDGE_SPACES

func _initialize() -> void:
	_run.call_deferred()


func _run() -> void:
	var args := OS.get_cmdline_user_args()
	var cases: Array = JSON.parse_string(FileAccess.get_file_as_string(args[0]))
	var fonts := {}
	var answers := []
	var labels := []
	for case in cases:
		var chain: Array[Font] = []
		for path in case.fonts:
			if not fonts.has(path):
				var font := FontFile.new()
				font.load_dynamic_font(path)
				font.allow_system_fallback = false
				if case.exact:
					font.hinting = TextServer.HINTING_NONE
					font.subpixel_positioning = TextServer.SUBPIXEL_POSITIONING_ONE_QUARTER
				fonts[path] = font
			chain.append(fonts[path])
		var main: Font = chain[0]
		main.fallbacks = chain.slice(1)
		var text := TextParagraph.new()
		text.width = case.width
		text.break_flags = TextServer.BREAK_MANDATORY | TextServer.BREAK_WORD_BOUND | TRIM
		if case.get("breakWords", false):
			text.break_flags |= TextServer.BREAK_ADAPTIVE
		if case.wrap == "any":
			text.break_flags = TextServer.BREAK_MANDATORY | TextServer.BREAK_GRAPHEME_BOUND | TRIM
		text.add_string(case.text, main, case.size, case.lang)
		var lines := []
		for i in text.get_line_count():
			var span := text.get_line_range(i)
			var missing := 0
			var width := 0.0
			for glyph in TextServerManager.get_primary_interface().shaped_text_get_glyphs(text.get_line_rid(i)):
				width += glyph.advance * glyph.repeat
				if (glyph.flags & TextServer.GRAPHEME_IS_VIRTUAL) == 0 and (glyph.index == 0 or not glyph.font_rid.is_valid()) and case.text.unicode_at(glyph.start) >= 32:
					missing += glyph.count if glyph.count else 1
			lines.append({ "start": span.x, "end": span.y, "width": width, "height": text.get_line_size(i).y, "missing": missing })
		answers.append(lines)
		labels.append(await _label(case, main))
	var file := FileAccess.open(args[1], FileAccess.WRITE)
	file.store_string(JSON.stringify({ "lines": answers, "labels": labels }))
	quit()


# The same text in a real Label with 3 pixels between lines: how many lines, and how tall.
func _label(case: Dictionary, font: Font) -> Array:
	var label := Label.new()
	label.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
	label.language = case.lang
	label.label_settings = LabelSettings.new()
	label.label_settings.font = font
	label.label_settings.font_size = case.size
	label.label_settings.line_spacing = 3
	label.autowrap_mode = TextServer.AUTOWRAP_ARBITRARY if case.wrap == "any" else TextServer.AUTOWRAP_WORD_SMART if case.get("breakWords", false) else TextServer.AUTOWRAP_WORD
	label.text = case.text
	root.add_child(label)
	label.size = Vector2(case.width, 10)
	await process_frame
	var answer := [label.get_line_count(), label.get_minimum_size().y]
	label.free()
	return answer
