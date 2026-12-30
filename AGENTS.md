# AGENTS.md

## Projet

Site personnel de William Fontaine (wfontaine.fr) : un site statique en français, généré par Astro et servi par Cloudflare Workers. Le dépôt est public. Ce fichier ne consigne que ce qui ne se devine pas et ce qui a déjà coûté une erreur ; le reste se lit dans le code.

La conception (identité, textes, maquette) vit dans le dépôt privé `freelance` de William. Les textes y sont validés avant d'arriver ici : on les recopie, on ne les réécrit pas.

## Versions

La pile est récente : ses versions diffèrent de ce que la mémoire ou les anciennes docs suggèrent.

| Version               | Ce qui change                                                                                                                                              |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Astro 7               | Compilateur Rust strict : une balise non fermée explicitement échoue au build, mais un `<script>` après `</html>` passe ; `compressHTML: 'jsx'` par défaut |
| Tailwind 4            | Config en CSS, pas de `tailwind.config` ; `source("..")` est relatif au fichier CSS ; `@theme` jamais dans un `@media`                                     |
| Node 26 / pnpm 12     | `.nvmrc` fait foi (local et CI) ; pas de Corepack ; `packageManager` épingle pnpm                                                                          |
| TypeScript 6          | Imposé par `@astrojs/check` et `typescript-eslint`, qui refusent TypeScript 7                                                                              |
| Cloudflare `_headers` | Un seul bloc par chemin : deux blocs sur le même chemin ne fusionnent pas                                                                                  |

Pour toute question Astro, interroger le serveur MCP de la doc (`.mcp.json`, `astro-docs`) plutôt que la mémoire ; Claude Code demande l'approbation au premier usage.

## Carte de `src/`

Astro ne réserve que `src/pages/` ; le reste est rangé par rôle, importé par l'alias `@/` (`tsconfig.json`, `paths`).

- `components/site/` : en-tête, pied de page, ligne de lecture ; `home/` : sections de l'accueil ; `annex/` : pages annexes ; `brand/` : ligne des Puys et monogramme (`panorama-180.json` à côté de `Skyline`, et `sky-flow.ts`, plugin Tailwind qui en tire le masque et les distances de l'arrivée du remplissage) ; `ui/` : briques génériques (`icons.ts` à côté d'`Icon`).
- `data/` : les YAML des collections de contenu (`content.config.ts`). `scripts/reveal.ts` : apparition au défilement. `site.ts` : e-mail, liens, pages de service et sections.
- `layouts/`, `styles/global.css`, `assets/` (images traitées par Astro).

## Recette

`pnpm verify` = `format:check`, `lint`, `knip`, `check`, `test`. Elle se juge à son code de sortie, sur l'état final. `pnpm test` construit `dist/`, le sert avec `wrangler dev` sur le port 8787 et lance Playwright en chromium (rapport HTML dans `playwright-report/`) ; firefox et webkit ne lancent que `motion.spec.ts` et `wrap.spec.ts`. La CI lance les trois moteurs en parallèle, dans l'image Playwright. `pnpm lhci` sert `dist/` et mesure Lighthouse ; sur une adresse réelle : `pnpm exec lhci autorun --collect.url=<URL>`. Les projets `finition-1440` et `finition-390` (`--project='finition-*'`, hors recette) enregistrent les vidéos à 60 i/s de la relecture image par image dans `screenshots/finition/`.

## Tests visuels

`tests/visual.spec.ts` (projet `visual`, hors `pnpm verify`) compare 12 captures du site construit aux images de `tests/visual.spec.ts-snapshots/` : accueil à 390 et 1440 px dans les deux thèmes, page de service, colophon, mentions légales, 404 et boîte de partage de la bannière. Elles ne se rendent à l'identique que dans l'image `mcr.microsoft.com/playwright` à la version de `@playwright/test` (la CI y tourne, `ci.yml`) : en local, passer par Docker (OrbStack), `node_modules` Linux dans un volume nommé.

Les références se régénèrent à un changement de design voulu et à chaque montée de Playwright (Renovate monte ensemble le paquet et l'étiquette de l'image). Une seule commande, qui lit l'image et pnpm dans `package.json`, avec `--update-snapshots` pour régénérer et sans pour comparer :

```sh
docker run --rm --ipc=host --init -v "$PWD":/work -v portfolio-visual-nm:/work/node_modules -w /work -e pnpm_config_engine_strict=false -e PNPM="$(node -p "require('./package.json').packageManager")" "mcr.microsoft.com/playwright:v$(node -p "require('./package.json').devDependencies['@playwright/test']")-noble" sh -c 'npm i -g "$PNPM" && pnpm install --frozen-lockfile && CI=1 pnpm exec playwright test --project=visual --update-snapshots'
```

`engine_strict` est relâché parce que le Node de l'image suit celle de Playwright, pas `.nvmrc`.

Le diff des PNG se relit dans la PR avant de fusionner.

## Déploiement et retour arrière

Le job `deploy` (push sur `main`, ou `workflow_dispatch`) vit dans l'environnement GitHub `production`, limité à la branche `main` : un déploiement lancé depuis une autre branche échoue à cette porte. Après un push sur `main`, il attend que le site en ligne serve exactement `dist/index.html` puis lance `pnpm test:edge` ; s'il échoue, il exécute `wrangler rollback` vers le déploiement précédent et le run reste rouge.
Le HTML servi par Cloudflare n'a pas d'ETag (seuls les fichiers statiques en portent) : il se revalide par `max-age=0, must-revalidate` et se retélécharge en entier, ce qui est accepté vu sa taille.

À la main : tableau de bord Cloudflare (Workers & Pages, le Worker, Deployments, menu de la version, Rollback) ou `pnpm exec wrangler rollback <version-id> --message "<raison>"`. Les versions déployées se listent par `pnpm exec wrangler deployments list` (`versions list` mêle aussi les préversions des PR) ; la version se retrouve par son tag, le SHA du commit déployé. Ensuite, une PR de revert : sinon le déploiement suivant remet la version fautive. Seules les 100 dernières versions comptent, préversions comprises, et celles de plus de 30 jours peuvent être supprimées.

## Zone Cloudflare

Réglages dont le site dépend, faits dans le tableau de bord (pas dans le dépôt) :

- Bot Fight Mode et JS Detections restent coupés (cookie `cf_clearance` et script hors CSP) ; la synchronisation des préférences de bots est coupée : le `robots.txt` du dépôt fait foi.
- Une Configuration Rule sur les noms du site coupe Email Obfuscation, Rocket Loader, Automatic HTTPS Rewrites et Web Analytics (« Disable RUM ») : ils réécrivent le `mailto:` ou injectent des scripts que la CSP refuse.
- Speed Brain est coupé pour toute la zone (en-tête `speculation-rules`).
- Le HSTS de la zone reste à Off : l'en-tête vient de `public/_headers`.

La fixture automatique de Playwright relève toute requête `/cdn-cgi/`, tout cookie et toute erreur de console : `pnpm test:edge` contre le site en ligne détecte une injection réactivée.

## Règles

- **Jetons seulement** : couleurs et tailles viennent des jetons déclarés dans `@theme` de `src/styles/global.css`. ESLint (`eslint-plugin-better-tailwindcss`) refuse toute valeur ou propriété arbitraire (`bg-[#f00]`, `w-(--x)`, `[color:red]`) et toute variante `dark:` (elle suit le thème du système et ignore le `color-scheme` de l'îlot : utiliser un jeton `light-dark()`) : déclarer un jeton dans `@theme` ou un `@utility` dans `global.css`.
- **Textes validés** : aucun texte inventé ou réécrit. Un texte qui manque se fait valider d'abord.
- **Confidentialité** : le dépôt est public. La règle sur ce qui peut y figurer est dans `profil/confidentialite.md` du dépôt privé `freelance` ; la lire avant d'ajouter un contenu qui touche un client.
- **Aucune information datée** dans le contenu (âge, années d'expérience calculées, « depuis X ans »).
- **CSP** : Astro pose la balise meta CSP (empreintes des scripts et styles). Aucun attribut `style="..."`, aucun `define:vars` : les trois moteurs les refusent. Une image calculée passe par une URI `data:` dans la feuille de style (`img-src 'self' data:`).
- **Largeurs et mouvement réduit** : tout écran se vérifie aux largeurs 360, 390, 768, 1280, 1440, 1920, 2560 et 3440, et avec `prefers-reduced-motion`.
- **Jamais terminé sans l'avoir vu** : captures des surfaces touchées dans les deux thèmes, et vue sur un appareil réel avant de clore un chantier visuel.
- **Typographie** : tiret simple, virgule ou parenthèses ; ni tiret cadratin ni demi-cadratin.

## Pièges vérifiés

- Sans `404.html`, Workers répond 404 avec un corps vide : la page 404 est `src/pages/404.astro` (`not_found_handling: "404-page"`).
- `trailingSlash: 'always'` : les URL de test portent leur `/` final (`/inexistant/`).
- Les polices sont des chaînes dans `astro.config.ts` : knip ne voit pas les paquets `@fontsource-variable/*`, ils sont dans `ignoreDependencies`.
- Un port 8787 occupé arrête `pnpm test` avec une erreur explicite : arrêter ce serveur par son PID.
- `public/_headers` : un seul bloc par motif (cloudflare/workers-sdk#17139), `_astro/*` en cache d'un an y compris sa 404 (un fichier disparu pendant la propagation d'un déploiement), accepté.
- `public/signature/` : les images de la signature mail de William, appelées par leur URL depuis chaque mail envoyé. Ni renommer ni déplacer.
- Sous un agent, `astro dev` d'Astro 7 se détache (`ASTRO_DEV_BACKGROUND`) et s'arrête par `pnpm exec astro dev stop`.
- `prefers-reduced-motion` vaut aussi à l'impression, où rien ne défile : un état caché en attente (`data-pending`) ou une arrivée en pause se garde par `not-print:`, sinon il s'imprime vide (`motion.spec.ts`).

## Méthode

La méthode est [Superpowers](https://github.com/obra/superpowers), un plugin installé dans l'agent. Ces règles priment sur ses skills :

- Une petite correction sans point ouvert se fait directement, sans design ni plan. Un changement de mise en page se valide d'abord sur une maquette.
- Les designs et les plans restent dans `docs/superpowers/`, ignoré par git : le dépôt est public.
- Une seule revue du changement fini, par un agent qui ne l'a pas écrit et qui cherche à le casser. Puis `pnpm verify` sur l'état final et une PR vers `main`, seule sortie : fusionner met le site en ligne, c'est William qui le fait.
- Ce qui a coûté du temps sans être écrit ici devient une issue `lesson`. La deuxième fois, un test, un lint ou une règle qui en remplace une autre.
