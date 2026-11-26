"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

// Selector de marca que guarda la elección en la URL (?marca=), para que
// las páginas de servidor filtren y el enlace se pueda compartir.
export default function BrandFilter({ brands, allLabel = "Todas las marcas" }: { brands: { id: string; name: string }[]; allLabel?: string | null }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const value = params.get("marca") ?? "";
  return (
    <select
      aria-label="Marca"
      className="input w-auto min-w-[180px] rounded-full bg-white py-2 text-[13px] shadow-pill"
      value={value}
      onChange={(e) => {
        const next = new URLSearchParams(params.toString());
        if (e.target.value) next.set("marca", e.target.value);
        else next.delete("marca");
        router.push(`${pathname}?${next.toString()}`);
      }}
    >
      {allLabel !== null && <option value="">{allLabel}</option>}
      {brands.map((b) => (
        <option key={b.id} value={b.id}>
          {b.name}
        </option>
      ))}
    </select>
  );
}
