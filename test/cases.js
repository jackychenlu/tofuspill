// Texts laid out both here and in Godot. Font paths are relative to the repository.
const latin = 'example/fonts/PressStart2P-Regular.ttf', japanese = 'example/fonts/DotGothic16-Regular.ttf';
const thai = 'example/fonts/Sarabun-Regular.ttf', arabic = 'example/fonts/Amiri-Regular.ttf';
const variable = 'test/fonts/PixelifySans-wght.ttf', hindi = 'test/fonts/Hind-Regular.ttf', korean = 'test/fonts/Gugi-Regular.ttf';

const texts = [
  ['en', [variable], 'The quick brown fox jumps over the lazy dog. AVAST! To Wake Tomorrow, 1,000.50 gold (each) is well-known.'],
  ['en', [latin], 'Press any key to continue... "Quit" without saving?'],
  ['de', [variable], 'Möchtest du das Spiel wirklich verlassen? Nicht gespeicherter Fortschritt geht verloren.'],
  ['fr', [thai], 'Êtes-vous sûr de vouloir quitter ? Les progrès non sauvegardés seront perdus !'],
  ['ru', [variable], 'Вы действительно хотите выйти? Несохранённый прогресс будет потерян.'],
  ['ja', [japanese], '「セーブデータ」が見つかりません。新しいゲームを始めますか？キャラクターのレベルは１２です……。'],
  ['ja', [latin, japanese], 'HPが30%以下になると、「バーサーク」が発動します！ちょっと待ってください。'],
  ['zh-TW', [latin, japanese], '前往北方的城堡，打倒魔王（Lv 99）。勇者大喊：「出發！」'],
  ['ko', [korean], '저장하지 않고 나가시겠습니까? 진행 상황이 사라집니다.'],
  ['th', [thai], 'คุณต้องการออกจากเกมโดยไม่บันทึกหรือไม่ ความคืบหน้าทั้งหมดจะหายไป'],
  ['ar', [arabic], 'هل تريد الخروج من اللعبة دون حفظ؟ لديك 25 قطعة ذهبية في Level 3.'],
  ['hi', [hindi], 'क्या आप बिना सहेजे खेल से बाहर निकलना चाहते हैं? आपकी प्रगति खो जाएगी।'],
  ['en', [variable], 'First line\nSecond line is a little longer\n\nLast'],
];

export const cases = texts.flatMap(([lang, fonts, text]) => [100, 155, 240, 1000].flatMap((width) => [
  { lang, fonts, text, width, size: 16, wrap: 'unicode' },
  { lang, fonts, text, width: width * 1.5, size: 23, wrap: 'unicode' },
]).concat([
  { lang, fonts, text, width: 61, size: 20, wrap: 'any' },
  { lang, fonts, text, width: 61, size: 20, wrap: 'unicode', breakWords: true },
]));
