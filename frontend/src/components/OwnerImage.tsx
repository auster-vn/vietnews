"use client";

import { useEffect, useRef, useState } from "react";

export default function OwnerImage({owner}: {owner: string}) {
  const ref = useRef<HTMLImageElement>(null);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => { setLoaded(Boolean(ref.current?.complete && ref.current.naturalWidth)); }, [owner]);
  return <span className="owner-image" aria-hidden="true">
    <span>{owner.slice(0, 2).toUpperCase()}</span>
    <img ref={ref} src={`https://github.com/${owner}.png?size=80`} alt="" width={40} height={40} loading="lazy"
      referrerPolicy="no-referrer" data-loaded={loaded} onLoad={() => setLoaded(true)} onError={() => setLoaded(false)}/>
  </span>;
}
