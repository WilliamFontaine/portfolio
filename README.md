# wfontaine.fr

Site personnel de William Fontaine, développeur web full-stack freelance. Astro 7, Tailwind 4, servi en fichiers statiques par Cloudflare Workers.

## Démarrer

Node 26.13.1 (`.nvmrc`) et pnpm 12 (champ `packageManager`, sans Corepack).

```bash
pnpm install
pnpm dev      # http://localhost:4321
```

## Commandes

| Commande      | Rôle                                                       |
| ------------- | ---------------------------------------------------------- |
| `pnpm dev`    | Serveur de développement                                   |
| `pnpm build`  | Construit `dist/`                                          |
| `pnpm serve`  | Sert `dist/` avec `wrangler dev` sur 127.0.0.1:8787        |
| `pnpm test`   | Playwright (chromium) contre `pnpm serve`                  |
| `pnpm verify` | Recette complète : format, lint, knip, types, build, tests |

Les conventions du projet et les pièges sont dans [AGENTS.md](AGENTS.md).

## Licence

Le code de ce dépôt (composants, scripts, styles, configuration, CI et tests) est sous licence MIT : voir [LICENSE](LICENSE).

La licence MIT ne couvre ni le contenu ni l'identité du site. Ces éléments sont © William Fontaine, sans licence accordée, et ne se réutilisent pas sans accord écrit :

- les textes du site, où qu'ils se trouvent (notamment `src/data/` et le texte des pages et des composants) ;
- le portrait (`src/assets/portrait.png`, `public/signature/portrait.png`) ;
- l'identité : le nom, le domaine wfontaine.fr, le monogramme (notamment `src/components/brand/Monogram.astro` et les favicons de `public/`), le tracé de la ligne des Puys (`src/components/brand/panorama-180.json` et ses rendus), `public/og.png` et `public/signature/`.

Le code qui dessine la ligne (`Ridge.astro`, `Skyline.astro` et les scripts voisins) reste sous MIT. Les captures de `tests/visual.spec.ts-snapshots/` montrent tout ce qui précède et ne sont pas couvertes non plus.

Éléments de tiers, chacun sous sa propre licence :

- photos de `src/assets/photos/` : Kristaps Ungurs (forêt) et Lau Clrd (train), sous la [licence Unsplash](https://unsplash.com/license) ;
- ligne des Puys : calculée depuis le RGE ALTI de l'IGN (Géoplateforme), données mises à jour le 1er octobre 2026, sous [Licence Ouverte 2.0](https://www.etalab.gouv.fr/licence-ouverte-open-licence/) ;
- polices et icônes, installées par npm : Space Grotesk et Manrope sous OFL-1.1, Phosphor sous MIT ; la licence de chaque logo Simple Icons figure dans `simple-icons/data/simple-icons.json`, et ces logos restent des marques de leurs propriétaires.
