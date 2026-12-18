import { useEffect, useRef, useState } from "react";

import { t } from "./i18n";

/**
 * The stamp on the demo of a freed item: it lands with a small jolt once half
 * of the demo scrolls into view, and stays. A click lands it again. With
 * reduced motion it is simply there.
 */
export function FreedStamp({
  license,
  thanks,
}: {
  license: string;
  /** who freed it, the stamp's middle line ("durch …", "by …") */
  thanks?: string;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const [landed, setLanded] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setLanded(true);
      return undefined;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setLanded(true);
          observer.disconnect();
        }
      },
      { threshold: 0.5 }
    );
    // half of the demo frame in view, not half of the stamp
    observer.observe(el.parentElement ?? el);
    return () => observer.disconnect();
  }, []);

  const again = () => {
    setLanded(false);
    // two frames: the lifted state has to be painted before it lands again
    requestAnimationFrame(() => requestAnimationFrame(() => setLanded(true)));
  };

  return (
    <button
      ref={ref}
      type="button"
      className="freed-stamp"
      data-landed={landed}
      onClick={again}
      title={t("Noch einmal stempeln", "Stamp again")}
    >
      <strong>{t("befreit", "set free")}</strong>
      {thanks && <em>{thanks}</em>}
      <span>
        {t(
          `${license}-Lizenz · Teil von carma`,
          `${license} licence · part of carma`
        )}
      </span>
    </button>
  );
}
