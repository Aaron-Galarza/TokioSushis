import type { Product, Category, Addon } from '@/types';
import { PUBLIC_API_URL } from '@/lib/public-api-url';

type ApiProduct = Omit<Product, 'id' | 'category'> & {
  _id: string;
  category: string | { _id: string };
};
type ApiCategory = Omit<Category, 'id'> & { _id: string };
type ApiAddon = { _id: string; title: string; price: number; active: boolean; categories?: Addon['categories'] };

export const menuService = {

  getProductDetail: async (id: string): Promise<Product> => {
    const response = await fetch(`${PUBLIC_API_URL}/products/${encodeURIComponent(id)}`, { cache: 'no-store' });
    if (!response.ok) throw new Error('No se pudieron cargar las opciones');
    const json = await response.json();
    if (!json.success || !json.data) throw new Error('Producto no disponible');
    return { ...json.data, id: json.data._id, category: typeof json.data.category === 'object' ? json.data.category._id : json.data.category };
  },

  // 1. OBTENER PRODUCTOS
  getProducts: async (): Promise<Product[]> => {
    try {
      const response = await fetch(`${PUBLIC_API_URL}/products`);
      if (!response.ok) throw new Error('Error al obtener productos');

      const json = await response.json();
      if (!json.success) throw new Error(json.error || 'Error en la API');

      return json.data.map((item: ApiProduct, index: number) => ({
        ...item,
        id: item._id,
        available: item.available ?? true,
        featured: item.featured ?? (index === 0),
        category: typeof item.category === 'object' ? item.category._id : item.category,
      }));
    } catch (error) {
      console.error('Error fetching products:', error);
      return [];
    }
  },

  // 2. OBTENER CATEGORÍAS
  getCategories: async (): Promise<Category[]> => {
    try {
      const response = await fetch(`${PUBLIC_API_URL}/categories`);
      if (!response.ok) throw new Error('Error al obtener categorías');

      const json = await response.json();
      if (!json.success) throw new Error(json.error || 'Error en la API');

      return json.data.map((item: ApiCategory) => ({
        ...item,
        id: item._id,
      }));
    } catch (error) {
      console.error('Error fetching categories:', error);
      return [];
    }
  },

  // 3. OBTENER ADICIONALES — opcionalmente filtrados por categoryId
  // El backend ya soporta GET /addons?category=<id>
  // Si categories está vacío en el adicional, el backend lo devuelve igual (aplica a todos)
  getAddons: async (categoryId?: string): Promise<Addon[]> => {
    try {
      const url = categoryId
        ? `${PUBLIC_API_URL}/addons?category=${categoryId}`
        : `${PUBLIC_API_URL}/addons`;

      const response = await fetch(url);
      if (!response.ok) throw new Error('Error al obtener adicionales');

      const json = await response.json();
      if (!json.success) throw new Error(json.error || 'Error en la API');

      return json.data.map((item: ApiAddon) => ({
        id: item._id,
        name: item.title,             // el backend guarda "title", el front usa "name"
        price: item.price,
        active: item.active,
        categories: item.categories ?? [], // array populado: [{ _id, name, active }]
      }));
    } catch (error) {
      console.error('Error fetching addons:', error);
      return [];
    }
  },

  // 4. OBTENER ESTADO DEL LOCAL
  getStoreStatus: async (): Promise<{ isOpen: boolean; message: string; banner?: string }> => {
    try {
      const response = await fetch(`${PUBLIC_API_URL}/config/status`, { cache: 'no-store', signal: AbortSignal.timeout(8000) });

      if (!response.ok) {
        console.warn('⚠️ Ruta /api/config/status falló. Usando estado cerrado por defecto.');
        return { isOpen: false, message: '', banner: '' };
      }

      const json = await response.json();

      if (json.success && json.data) {
        return {
          isOpen: json.data.isOpen === true,
          message: json.data.message ?? '',
          banner: json.data.banner ?? '',
        };
      }

      return { isOpen: false, message: '', banner: '' };
    } catch {
      console.warn('⚠️ No se pudo conectar al backend de configuración. Local cerrado por defecto.');
      return { isOpen: false, message: '', banner: '' };
    }
  },
};
