// Match the application's class-based dark mode and interaction utilities locally.
module.exports = {
  darkMode: 'class',
  theme: {
    extend: {
      colors: { cream: '#fffaf5', zinc: { 50: '#fafafa', 900: '#18181b' } },
      fontFamily: {
        sans: ['Inter', 'sans-serif'], creative: ['Dancing Script', 'cursive'],
        arabic: ['Cairo', 'sans-serif'], athkar: ['Tajawal', 'sans-serif'],
        quran: ['Amiri', 'serif'], hand: ['Caveat', 'cursive']
      }
    }
  }
};
