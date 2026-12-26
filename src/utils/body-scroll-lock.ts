/**
 * Bloqueo de scroll del body con contador de referencias para modales/sheets apilados.
 * Evita que cerrar un modal hijo deje document.body.style.overflow atrapado en "hidden".
 */
let activeLocks = 0;
let savedOverflow = "";

export interface BodyScrollTarget {
  body: {
    style: {
      overflow: string;
    };
  };
}

export function acquireBodyScrollLock(doc: BodyScrollTarget = document): () => void {
  if (activeLocks === 0) {
    savedOverflow = doc.body.style.overflow;
    doc.body.style.overflow = "hidden";
  }
  activeLocks += 1;

  let released = false;
  return () => {
    if (released) return;
    released = true;
    activeLocks = Math.max(0, activeLocks - 1);
    if (activeLocks === 0) {
      doc.body.style.overflow = savedOverflow;
    }
  };
}

export function getActiveBodyScrollLockCount(): number {
  return activeLocks;
}
