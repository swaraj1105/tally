"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api, BUILT_IN_CATEGORIES, type CategoryInfo } from "./api";

type Value = {
  categories: CategoryInfo[];
  names: string[];
  add: (name: string) => Promise<string>;
  remove: (name: string) => Promise<void>;
};

const Ctx = createContext<Value>({
  categories: BUILT_IN_CATEGORIES.map((name) => ({ name, custom: false })),
  names: [...BUILT_IN_CATEGORIES],
  add: async (n) => n,
  remove: async () => {},
});

export const useCategories = () => useContext(Ctx);

/** The built-in categories plus the ones this user made. Loaded once and shared by every screen. */
export function CategoriesProvider({ children }: { children: React.ReactNode }) {
  const [categories, setCategories] = useState<CategoryInfo[]>(
    () => BUILT_IN_CATEGORIES.map((name) => ({ name, custom: false })));

  useEffect(() => { api.categories().then(setCategories).catch(() => {}); }, []);

  const add = useCallback(async (name: string) => {
    const made = await api.addCategory(name);
    setCategories((c) => [...c, made]);
    return made.name;
  }, []);

  const remove = useCallback(async (name: string) => {
    await api.removeCategory(name);
    setCategories((c) => c.filter((x) => x.name !== name));
  }, []);

  const value = useMemo(() => ({ categories, names: categories.map((c) => c.name), add, remove }), [categories, add, remove]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
