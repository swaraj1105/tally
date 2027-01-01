"use client";

import { useState } from "react";

/** A category pill that lights up when its category changes. With onClick it is a button. */
export default function CategoryPill({ category, className, onClick, ...rest }:
  React.ButtonHTMLAttributes<HTMLButtonElement> & { category: string }) {
  const [was, setWas] = useState(category);
  const [changes, setChanges] = useState(0);
  if (was !== category) {
    setWas(category);
    setChanges(changes + 1);
  }
  const Tag = onClick ? "button" : "span";
  // The key starts the tint again if the category changes twice.
  return (
    <Tag key={changes} {...(onClick ? { type: "button" as const, onClick, ...rest } : {})}
      className={`${className} ${changes ? "pill-new" : ""}`}>{category}</Tag>
  );
}
