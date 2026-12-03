import { useEffect, useState } from "react";

/** the `ff` values in the url hash's query: `#/?ff=water` or `ff=a,b` */
const readFlags = (): string[] => {
  const hash = window.location.hash;
  const query = hash.includes("?") ? hash.slice(hash.indexOf("?") + 1) : "";
  return new URLSearchParams(query)
    .getAll("ff")
    .flatMap((value) => value.split(","))
    .map((value) => value.trim())
    .filter(Boolean);
};

/** whether `ff=<name>` is in the url hash; follows changes of the hash */
export const useHashFlag = (name: string): boolean => {
  const [on, setOn] = useState(() => readFlags().includes(name));
  useEffect(() => {
    const update = () => setOn(readFlags().includes(name));
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, [name]);
  return on;
};
