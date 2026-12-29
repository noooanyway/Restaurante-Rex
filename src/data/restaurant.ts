import carta from './ementa.json';

export const restaurant: { name: string; address: string | null; phone: string | null; email: string | null; bookingUrl: string | null } = {
  name: 'Furna', address: 'Ladeira de Santo António, 9940-207 Santo António', phone: '925 204 024', email: 'furna.restaurante00@gmail.com', bookingUrl: null,
};
export const photos = {
  garden: { src: '/Restaurante-Rex/images/materia.webp', alt: 'Couve, espargos e batatas numa composição de ingredientes', author: 'Toa Heftiba', url: 'https://unsplash.com/photos/green-cabbage-and-brown-potato-T87aXDZD6RQ' },
  sea: { src: '/Restaurante-Rex/images/mar.webp', alt: 'Pormenor de sardinhas prateadas num mercado', author: 'Romeio Paul', url: 'https://unsplash.com/photos/a-pile-of-fish-7CDmNCJdcc8' },
};
export type Dish = { name: string; ingredients: string; price: string };
type BilingualDish = Dish & { nameEn?: string; ingredientsEn?: string; priceEn?: string };
type Section<T = Dish> = { id: string; category: string; dishes: T[] };
const source: (Section<BilingualDish> & { categoryEn?: string })[] = carta;

export const menu: Section[] = source;
export const menuEn: Section[] = source.map(section => ({
  id: section.id,
  category: section.categoryEn ?? section.category,
  dishes: section.dishes.map(dish => ({
    name: dish.nameEn ?? dish.name,
    ingredients: dish.ingredientsEn ?? dish.ingredients,
    price: dish.priceEn ?? dish.price,
  })),
}));
