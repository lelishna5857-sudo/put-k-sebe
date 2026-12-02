// CommonJS entry point shared by the existing bot and other deck readers.
const entries = require('./content/cards.json');
module.exports = Object.keys(entries).sort().map(key => {
  const { title, situation, mood, practice } = entries[key];
  return [title, situation, mood, practice];
});
