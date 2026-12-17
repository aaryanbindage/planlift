/* Planlift shared page helpers. */
const $ = id => document.getElementById(id), V = Vision;
const el = (t, p = {}, kids = []) => { const e = document.createElement(t); for (const k in p) if (k.startsWith('aria-')) e.setAttribute(k, p[k]); else e[k] = p[k]; e.append(...kids); return e; };
