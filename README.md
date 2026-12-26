# SkiHub

Et 3D-skispill i nettleseren med tre baner: utfor, slalåm og freestyle. Virker på PC, iPad og telefon, uten å laste ned noe.

## Styring

| | Tastatur og mus | Berøring |
|---|---|---|
| Sving, og spinn i lufta | A / D eller piltaster | Dra sidelengs på venstre side |
| Hopp | Hold mellomrom eller venstre museknapp, og slipp | Hold på høyre side av skjermen, og slipp |
| Brems | S | Brems-knappen |
| Backflip / frontflip | S / W i lufta | Knappene til høyre |
| Cork / bio / flatspin | E / Q / F i lufta | Knappene til høyre |
| Butter (på snøen) | B sammen med A / D | Butter-knappen, og dra sidelengs |
| Hockey | W | Hold på høyre side |
| Flytte på skiene i lufta | Beveg musa | Dra opp eller ned på venstre side |
| Grabs (Safety, Mute, Japan, Tail) | J, K, L, I | Knappene til høyre |
| Pause / start på nytt | P / R | Pauseknappen |

Backflip med spinn blir en rodeo, og frontflip med spinn blir en misty.

Grabs virker sammen med alle triks. Slipper du cork, bio eller flatspin og tar en grab med en gang, fortsetter spinnet av seg selv så lenge du holder.

Slipp triksknappen før du lander. Triks på rad gir kombo, og samme triks om igjen gir færre poeng.

## Legge det på nett

Spillet er bare statiske filer. På GitHub: **Settings → Pages → Deploy from a branch → main / (root)**.

## Teknisk

Laget med [three.js](https://threejs.org) (MIT-lisens, filen `three.module.min.js`).
`maps.js` er banene, `physics.js` er fysikk, triks og poeng, `world.js` og `rider.js` er grafikken, og `main.js` er styring og menyer.