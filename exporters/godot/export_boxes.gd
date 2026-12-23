# Writes the size, font and wrapping of every text control in your scenes, for tofuspill.
#
#   godot --headless --path your/project -s export_boxes.gd -- boxes.json [res://ui/menu.tscn ...]
#
# With no scenes named, it opens every .tscn in the project. Scripts in those scenes run as they do in the game.
# Works with Label, Button and RichTextLabel. The text typed in the control is taken as the translation key.
extends SceneTree

const WRAPS := {
	TextServer.AUTOWRAP_OFF: "none",
	TextServer.AUTOWRAP_ARBITRARY: "any",
	TextServer.AUTOWRAP_WORD: "unicode",
	TextServer.AUTOWRAP_WORD_SMART: "unicode",
}

var boxes: Array[Dictionary] = []
var skipped := 0


func _initialize() -> void:
	_run.call_deferred()


func _run() -> void:
	var args := OS.get_cmdline_user_args()
	if args.is_empty():
		printerr("Say where to write: -- boxes.json")
		quit(2)
		return
	# Show the keys themselves, so that no language decides how large a box is.
	root.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
	var scenes: Array = Array(args.slice(1)) if args.size() > 1 else _find_scenes("res://")
	for path: String in scenes:
		var scene := load(path) as PackedScene
		if scene == null:
			printerr("Cannot open ", path)
			quit(2)
			return
		var node := scene.instantiate()
		root.add_child(node)
		await process_frame
		await process_frame
		_walk(node, node, path)
		node.queue_free()
		await process_frame
	var file := FileAccess.open(args[0], FileAccess.WRITE)
	if file == null:
		printerr("Cannot write ", args[0])
		quit(2)
		return
	file.store_string(JSON.stringify(boxes, "  ") + "\n")
	print("%d boxes from %d scenes written to %s" % [boxes.size(), scenes.size(), args[0]])
	if skipped:
		print("%d of them use Godot's built-in font, so they have no \"font\". Give one under \"defaults\"." % skipped)
	quit()


func _find_scenes(folder: String) -> Array:
	var found := []
	for name in DirAccess.get_files_at(folder):
		if name.ends_with(".tscn"):
			found.append(folder.path_join(name))
	for name in DirAccess.get_directories_at(folder):
		if not name.begins_with("."):
			found.append_array(_find_scenes(folder.path_join(name)))
	return found


func _walk(node: Node, scene: Node, path: String) -> void:
	if node is Label or node is Button or node is RichTextLabel:
		if not node.text.strip_edges().is_empty():
			boxes.append(_box(node, "%s %s" % [path.trim_prefix("res://"), scene.get_path_to(node)]))
	for child in node.get_children():
		_walk(child, scene, path)


func _box(node: Control, name: String) -> Dictionary:
	var rich := node is RichTextLabel
	var font_name := "normal_font" if rich else "font"
	var size_name := "normal_font_size" if rich else "font_size"
	var font := node.get_theme_font(font_name)
	var font_size := node.get_theme_font_size(size_name)
	var gap := float(node.get_theme_constant("line_separation" if rich else "line_spacing"))
	if node is Label and node.label_settings != null:
		if node.label_settings.font != null:
			font = node.label_settings.font
		font_size = node.label_settings.font_size
		gap = node.label_settings.line_spacing
	var room := node.size - node.get_theme_stylebox("normal").get_minimum_size()
	if node is Button and node.icon != null and node.icon_alignment != HORIZONTAL_ALIGNMENT_CENTER:
		room.x -= node.icon.get_width() + node.get_theme_constant("h_separation")
	var box := {
		"key": node.text, "name": name, "engine": "godot",
		"width": snappedf(room.x, 0.01), "height": snappedf(room.y, 0.01), "size": font_size, "lineGap": gap,
		"wrap": WRAPS[node.autowrap_mode], "breakWords": node.autowrap_mode == TextServer.AUTOWRAP_WORD_SMART,
	}
	if rich:
		box.markup = "bbcode" if node.bbcode_enabled else "none"
		# A box that scrolls or grows has no fixed height.
		if node.scroll_active or node.fit_content:
			box.erase("height")
	if node is Label and node.max_lines_visible > 0:
		box.lines = node.max_lines_visible
	var files := []
	_font_files(font, files)
	if files.is_empty():
		skipped += 1
	else:
		box.font = files
	return box


func _font_files(font: Font, files: Array) -> void:
	if font is FontVariation:
		if font.base_font != null:
			var first := files.size()
			_font_files(font.base_font, files)
			var axes := {}
			for tag in font.variation_opentype:
				axes[tag if tag is String else _tag_text(tag)] = font.variation_opentype[tag]
			if files.size() > first and not axes.is_empty():
				files[first] = { "file": files[first], "axes": axes }
	elif font is FontFile and font.resource_path.begins_with("res://") and not font.resource_path.contains("::"):
		files.append(font.resource_path.trim_prefix("res://"))
	if font != null:
		for fallback in font.fallbacks:
			_font_files(fallback, files)


# 2003265652 is "wght".
func _tag_text(tag: int) -> String:
	return String.chr(tag >> 24 & 255) + String.chr(tag >> 16 & 255) + String.chr(tag >> 8 & 255) + String.chr(tag & 255)
