// The trial bot and its mobile player use the same illustrations and recordings.
export const samples = [
  { id: 19, image: 'images/19_Право_хотеть.jpg', audio: 'audio/19.mp3' },
  { id: 20, image: 'images/20_Истинное_желание.jpg', audio: 'audio/20.mp3' },
  { id: 21, image: 'images/21_Мечта.jpg', audio: 'audio/21.mp3' },
  { id: 22, image: 'images/22_Ценности.jpg', audio: 'audio/22.mp3' },
  { id: 23, image: 'images/23_Смысл.jpg', audio: 'audio/23.mp3' },
  { id: 24, image: 'images/IMG_20261123_214127_702.jpg', audio: 'audio/goal-original.mp3' }
];

export function voicePath(sample) {
  return sample.audio.replace('audio/', 'audio/vk/').replace('.mp3', '.ogg');
}
