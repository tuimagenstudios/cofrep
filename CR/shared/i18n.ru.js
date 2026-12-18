// Textos en ruso de las alertas de revisión.
export const FLAG_TEXT = {
  no_geo: 'Без геолокации',
  low_accuracy: 'Низкая точность геолокации',
  far: (n) => `${n} м от точки`,
  outside_window: 'Визит вне окна',
  short_stay: 'Мало времени на точке',
  no_exif: 'Нет даты съёмки',
  photo_date: 'Фото не из визита',
  dup_photo: 'Фото из другого визита',
  over_limit: 'Чек сверх лимита',
};
