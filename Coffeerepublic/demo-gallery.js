// Seed only the authorized demonstration media. Deletion stays local to each visitor.
const reviewGallerySamples = [
  ['grind','Пять степеней помола кофе','grind.png'],
  ['temperature','Температура воды и вкус кофе','temperature.png'],
  ['barista','Навыки настоящего бариста','barista.png'],
  ['drinks','Популярные кофейные напитки','drinks.png'],
  ['espresso','Эспрессо','espresso.mp4']
];
async function seedReviewGallery() {
  try {
    const existing = await materialOperation('readonly', store=>store.getAll());
    const originalVideo = existing.find(item=>item.filename==='cyberspacecreation_DfPA0C5oS6b.mp4');
    if(originalVideo) {
      originalVideo.title='Эспрессо';
      originalVideo.filename='espresso.mp4';
      originalVideo.gallery=true;
      await materialOperation('readwrite', store=>store.put(originalVideo));
    }
    for (const [key,title,filename] of reviewGallerySamples) {
      const id = 'cofrep-review-' + key;
      if (existing.some(item=>item.id===id || item.filename===filename || item.title.includes(title.toLowerCase()) || item.title===title)) continue;
      // Preserve the original local samples instead of duplicating them.
      const originalNames = {grind:'Пять степеней помола кофе.png',temperature:'Чайник_ пять температур кофе.png',barista:'Infografía del barista rodeada de café.png',drinks:'Guía visual de cafés populares.png'};
      if(existing.some(item=>item.filename===originalNames[key])) continue;
      const response = await fetch('./assets/gallery/' + filename);
      if(!response.ok) throw new Error('Gallery sample unavailable');
      const file = await response.blob();
      await materialOperation('readwrite', store=>store.put({id,title,filename,file,category:filename.endsWith('.mp4')?4:1,text:'Демонстрационный материал для просмотра и скачивания. Рецептуры и параметры необходимо утвердить в кофейне.',extraction:'original',created:'2026-11-29T00:00:00Z',author:'director',gallery:true}));
    }
    materialStore.items = await materialOperation('readonly', store=>store.getAll());
    materialStore.loaded = true;
    render();
  } catch {
    // Other sections stay usable if this browser blocks local media storage.
    console.warn('Демонстрационная галерея недоступна. Проверьте подключение и разрешение на хранение данных.');
  }
}
seedReviewGallery();
