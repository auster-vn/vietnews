"use client";

import { useEffect, useRef, useState } from "react";

export default function OwnerImage({owner}: {owner: string}) {
  const ref = useRef<HTMLImageElement>(null);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => { setLoaded(Boolean(ref.current?.complete && ref.current.naturalWidth)); }, [owner]);
  return <span className="owner-image" role="img" aria-label={`Avatar của ${owner}`}>
    <span aria-hidden="true">{owner.slice(0, 2).toUpperCase()}</span>
    <img ref={ref} src={`https://avatars.githubusercontent.com/${owner}?s=256`} alt="" width="160" height="160"
      referrerPolicy="no-referrer" data-loaded={loaded} onLoad={() => setLoaded(true)} onError={() => setLoaded(false)}/>
  </span>;
}
