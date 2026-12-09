"use client";

import { useEffect, useRef, useState } from "react";

export default function OwnerImage({owner, compact = false}: {owner: string; compact?: boolean}) {
  const ref = useRef<HTMLImageElement>(null);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => { setLoaded(Boolean(ref.current?.complete && ref.current.naturalWidth)); }, [owner]);
  return <span className="owner-image" role={compact ? undefined : "img"} aria-hidden={compact || undefined} aria-label={compact ? undefined : `Avatar của ${owner}`}>
    <span aria-hidden="true">{owner.slice(0, 2).toUpperCase()}</span>
    <img ref={ref} src={`https://github.com/${owner}.png?size=${compact ? 80 : 256}`} alt="" width={compact ? 40 : 160} height={compact ? 40 : 160} loading={compact ? "lazy" : undefined}
      referrerPolicy="no-referrer" data-loaded={loaded} onLoad={() => setLoaded(true)} onError={() => setLoaded(false)}/>
  </span>;
}
