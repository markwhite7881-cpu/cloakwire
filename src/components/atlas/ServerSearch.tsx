import { Search, X } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { useMemo, useRef } from "react";

export function useServerMatch(query: string) {
  const { locale } = useI18n();
  const regions = useMemo(() => new Intl.DisplayNames([locale], {type:"region"}), [locale]);
  const needle = query.trim().toLocaleLowerCase(locale);
  return (name: string, code: string, provider = "") => {
    if (!needle) return true;
    const country = /^[A-Z]{2}$/.test(code) ? regions.of(code) : "";
    return [name, country, code, provider].some(value => value?.toLocaleLowerCase(locale).includes(needle));
  };
}

export function ServerSearch({value, onChange}: {value: string; onChange: (next: string) => void}) {
  const { t } = useI18n();
  const field = useRef<HTMLInputElement>(null);
  return <div className="atlas-server-search">
    <Search aria-hidden="true" size={17} />
    <input ref={field} type="search" autoComplete="off" spellCheck={false}
      aria-label={t("servers.searchPlaceholder")} placeholder={t("servers.searchPlaceholder")} value={value}
      onChange={e=>onChange(e.target.value)}
      onKeyDown={e=>{
        if (e.key==="Escape" && value) { e.preventDefault(); e.stopPropagation(); onChange(""); }
      }} />
    {value && <button type="button" aria-label={t("servers.clearSearch")} onClick={()=>{onChange(""); field.current?.focus();}}>
      <X size={16} />
    </button>}
  </div>;
}
