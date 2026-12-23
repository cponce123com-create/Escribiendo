"use client";

import { Fragment, useId, useState } from "react";
import styles from "./home.module.css";

const NAME = "Clara";
const EXCERPTS = [
  ["La casa junto al río", "Eso fue lo primero que vio Clara al bajar del tren."],
  ["El mapa de los días", "Clara pasó el dedo por las letras. —¿Ha escrito? —preguntó Clara."],
  ["La última estación", "Llegó con una maleta idéntica a la de Clara."],
] as const;
const total = EXCERPTS.reduce((sum, [, text]) => sum + text.split(NAME).length - 1, 0);

/** Muestra lo que hace «Buscar y reemplazar» sin tener que crear una cuenta. */
export function RenameDemo() {
  const id = useId();
  const [name, setName] = useState("Lucía");
  const shown = name.trim() || NAME;

  return (
    <div className={styles.rename}>
      <div className={styles.renameFields}>
        <div>
          <span>Buscar</span>
          <strong>{NAME}</strong>
        </div>
        <div>
          <label htmlFor={id}>Reemplazar por</label>
          <input
            id={id}
            value={name}
            maxLength={24}
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => setName(event.target.value)}
          />
        </div>
      </div>
      <ul>
        {EXCERPTS.map(([chapter, text]) => (
          <li key={chapter}>
            <h3>{chapter}</h3>
            <p>
              {text.split(NAME).map((part, index) => (
                <Fragment key={index}>
                  {index > 0 ? <mark>{shown}</mark> : null}
                  {part}
                </Fragment>
              ))}
            </p>
          </li>
        ))}
      </ul>
      <p className={styles.renameCount}>
        {total} coincidencias en {EXCERPTS.length} capítulos
      </p>
    </div>
  );
}
