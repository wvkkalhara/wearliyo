// Draws the starter wardrobe, sandbox catalogue, blank garments and app icons as flat lays.
// Run with: npm run assets
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import sharp from 'sharp';

const data = JSON.parse(readFileSync(new URL('../src/shared/samples.json', import.meta.url), 'utf8'));
const W = 800;
const H = 1000;
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-');

const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (h, to, t) => '#' + rgb(h).map((v, i) => Math.round(v + (to[i] - v) * t).toString(16).padStart(2, '0')).join('');
const dark = (h, t) => mix(h, [0, 0, 0], t);
const light = (h, t) => mix(h, [255, 255, 255], t);
const lum = (h) => { const [r, g, b] = rgb(h); return (r * 0.3 + g * 0.59 + b * 0.11) / 255; };

/** Each drawing returns the silhouette, interior panels, seams and folds. */
const G = {
  tee: () => ({
    body: 'M292 150 C330 190 470 190 508 150 L572 172 C640 200 690 262 728 356 L622 412 L592 366 C598 520 600 690 604 846 C470 866 330 866 196 846 C200 690 202 520 208 366 L178 412 L72 356 C110 262 160 200 228 172 Z',
    inner: 'M292 150 C330 190 470 190 508 150 C470 168 330 168 292 150 Z',
    rib: 'M292 150 C326 208 474 208 508 150 L524 156 C486 236 314 236 276 156 Z',
    seams: ['M228 172 C214 240 208 300 208 366', 'M572 172 C586 240 592 300 592 366', 'M88 330 C120 356 154 376 186 390', 'M712 330 C680 356 646 376 614 390', 'M198 822 C330 842 470 842 602 822'],
    folds: ['M240 380 C290 470 270 620 300 780', 'M560 390 C520 480 540 620 500 760', 'M400 620 C380 700 400 760 390 830', 'M214 300 C260 320 300 330 330 380', 'M586 300 C550 320 510 336 480 380'],
  }),
  longsleeve: () => ({
    body: 'M296 130 C334 168 466 168 504 130 L566 152 C632 184 654 270 672 380 L728 812 L650 832 L600 470 C602 600 604 720 606 846 C470 866 330 866 194 846 C196 720 198 600 200 470 L150 832 L72 812 L128 380 C146 270 168 184 234 152 Z',
    inner: 'M296 130 C334 168 466 168 504 130 C466 148 334 148 296 130 Z',
    rib: 'M296 130 C330 186 470 186 504 130 L520 137 C482 214 318 214 280 137 Z',
    cuffs: ['M74 786 L154 806 L150 832 L72 812 Z', 'M726 786 L646 806 L650 832 L728 812 Z'],
    seams: ['M234 152 C214 240 202 340 200 470', 'M566 152 C586 240 598 340 600 470', 'M196 822 C330 842 470 842 604 822'],
    folds: ['M240 400 C290 500 264 640 300 780', 'M560 400 C520 500 544 640 500 770', 'M140 420 C160 520 130 620 130 720', 'M660 420 C640 520 670 620 670 720'],
  }),
  sweat: () => ({
    ...G.longsleeve(),
    body: 'M292 134 C332 170 468 170 508 134 L576 158 C650 190 676 280 692 390 L736 806 L640 830 L608 490 C610 610 612 730 610 852 C470 870 330 870 190 852 C188 730 190 610 192 490 L160 830 L64 806 L108 390 C124 280 150 190 224 158 Z',
    cuffs: ['M68 764 L166 788 L160 830 L64 806 Z', 'M732 764 L634 788 L640 830 L736 806 Z', 'M190 806 C330 824 470 824 610 806 L610 852 C470 870 330 870 190 852 Z'],
    seams: ['M224 158 C206 250 194 350 192 490', 'M576 158 C594 250 606 350 608 490', 'M376 206 L400 246 L424 206'],
  }),
  hoodie: () => ({
    body: 'M266 176 C276 84 338 46 400 46 C462 46 524 84 534 176 L586 196 C656 226 684 310 698 414 L738 820 L642 842 L612 510 C616 630 616 750 612 866 C470 884 330 884 188 866 C184 750 184 630 188 510 L158 842 L62 820 L102 414 C116 310 144 226 214 196 Z',
    inner: 'M308 190 C300 120 348 88 400 88 C452 88 500 120 492 190 C470 240 432 262 400 270 C368 262 330 240 308 190 Z',
    rib: 'M266 176 C282 250 350 292 400 300 C450 292 518 250 534 176 C518 220 450 268 400 276 C350 268 282 220 266 176 Z',
    cuffs: ['M66 778 L164 800 L158 842 L62 820 Z', 'M734 778 L636 800 L642 842 L738 820 Z', 'M187 820 C330 838 470 838 613 820 L612 866 C470 884 330 884 188 866 Z'],
    panels: ['M262 640 L538 640 L584 800 C460 814 340 814 216 800 Z'],
    seams: ['M214 196 C200 290 190 390 188 510', 'M586 196 C600 290 610 390 612 510', 'M352 288 C350 340 346 390 350 430', 'M448 288 C450 350 456 380 450 450', 'M262 640 L216 800', 'M538 640 L584 800', 'M262 640 L538 640'],
    folds: ['M236 420 C280 500 264 560 280 620', 'M564 420 C524 500 540 560 520 620', 'M130 440 C150 540 122 640 120 730', 'M670 440 C650 540 678 640 680 730'],
  }),
  knit: () => ({ ...G.sweat(), knit: true, rib: 'M288 126 C332 160 468 160 512 126 L526 140 C486 222 314 222 274 140 Z' }),
  shirt: () => ({
    body: 'M300 118 L400 166 L500 118 L574 146 C644 180 664 270 680 380 L726 800 L646 820 L604 480 C606 600 610 730 612 840 C540 882 470 888 400 880 C330 888 260 882 188 840 C190 730 194 600 196 480 L154 820 L74 800 L120 380 C136 270 156 180 226 146 Z',
    inner: 'M330 124 L400 166 L470 124 C440 108 360 108 330 124 Z',
    panels: ['M300 118 L330 112 L400 168 L352 236 L292 140 Z', 'M500 118 L470 112 L400 168 L448 236 L508 140 Z', 'M462 330 L556 330 L556 420 L509 446 L462 420 Z'],
    cuffs: ['M78 752 L160 770 L154 820 L74 800 Z', 'M722 752 L640 770 L646 820 L726 800 Z'],
    seams: ['M386 176 L386 880', 'M418 180 L418 880', 'M226 146 C206 250 198 350 196 480', 'M574 146 C594 250 602 350 604 480', 'M462 350 L556 350'],
    buttons: [[402, 210], [402, 320], [402, 430], [402, 540], [402, 650], [402, 760]],
    folds: ['M244 420 C290 520 262 660 300 800', 'M560 520 C520 600 550 700 510 800', 'M140 420 C160 520 128 620 126 720', 'M660 420 C640 520 672 620 674 720'],
  }),
  dress: () => ({
    body: 'M318 92 L330 92 C336 160 350 206 400 214 C450 206 464 160 470 92 L482 92 C486 170 500 210 530 240 C524 320 516 380 524 440 C556 580 606 740 636 906 C480 936 320 936 164 906 C194 740 244 580 276 440 C284 380 276 320 270 240 C300 210 314 170 318 92 Z',
    seams: ['M276 440 C350 456 450 456 524 440', 'M168 884 C320 912 480 912 632 884'],
    folds: ['M320 460 C290 600 250 740 230 890', 'M370 460 C360 620 340 760 330 910', 'M430 460 C440 620 470 760 480 910', 'M480 460 C510 600 550 740 570 890', 'M340 240 C360 290 360 340 340 420', 'M470 250 C440 300 450 350 460 420'],
  }),
  trousers: () => ({
    body: 'M250 70 L550 70 C562 120 570 180 576 250 C590 460 590 700 586 930 L444 936 C438 720 424 520 400 350 C376 520 362 720 356 936 L214 930 C210 700 210 460 224 250 C230 180 238 120 250 70 Z',
    panels: ['M250 70 L550 70 L556 112 L244 112 Z'],
    seams: ['M400 112 L400 350', 'M418 112 C420 170 416 220 400 250', 'M246 124 C262 176 250 210 230 226', 'M554 124 C538 176 550 210 570 226', 'M214 906 L357 912', 'M443 912 L586 906', 'M292 70 L292 112', 'M508 70 L508 112'],
    buttons: [[402, 91]],
    folds: ['M290 260 C300 460 282 700 286 900', 'M512 260 C500 460 518 700 514 900', 'M380 340 C340 380 300 390 260 380', 'M420 340 C460 380 500 390 540 380'],
  }),
  pleated: () => ({
    ...G.trousers(),
    body: 'M258 70 L542 70 C560 130 586 200 600 290 C620 500 622 720 620 930 L440 936 C434 720 422 520 400 360 C378 520 366 720 360 936 L180 930 C178 720 180 500 200 290 C214 200 240 130 258 70 Z',
    panels: ['M258 70 L542 70 L548 108 L252 108 Z'],
    seams: ['M400 108 L400 360', 'M330 108 L318 250', 'M356 108 L348 220', 'M470 108 L482 250', 'M444 108 L452 220', 'M262 120 L222 240', 'M538 120 L578 240'],
    folds: ['M318 250 C290 480 272 720 270 926', 'M482 250 C510 480 528 720 530 926', 'M380 360 C350 420 330 440 300 450', 'M420 360 C450 420 470 440 500 450'],
  }),
  skirt: () => ({
    body: 'M286 170 L514 170 C526 214 540 262 556 320 C596 460 640 620 668 800 C610 830 500 846 400 846 C300 846 190 830 132 800 C160 620 204 460 244 320 C260 262 274 214 286 170 Z',
    panels: ['M286 170 L514 170 L524 212 L276 212 Z'],
    seams: ['M318 212 C296 420 262 640 238 828', 'M350 212 C338 420 320 640 308 840', 'M384 212 C380 420 376 640 372 846', 'M416 212 C420 420 424 640 428 846', 'M450 212 C462 420 480 640 492 840', 'M482 212 C504 420 538 640 562 828'],
    folds: ['M302 230 C276 430 230 640 200 810', 'M368 230 C360 440 348 650 340 840', 'M434 230 C442 440 452 650 460 840', 'M498 230 C524 430 570 640 600 810'],
  }),
  flats: () => ({ shoe: true,
    body: 'M104 560 C100 520 108 492 126 478 C190 530 300 552 420 538 C470 530 500 516 540 520 C620 528 690 566 706 612 C712 634 708 648 698 654 L112 654 C104 626 104 590 104 560 Z',
    sole: 'M106 644 L702 644 C708 660 700 672 684 674 L130 674 C110 674 102 662 106 644 Z', soleHex: '#8d5b62',
    inner: 'M126 478 C190 530 300 552 420 538 C470 530 500 516 540 520 C440 500 240 470 126 478 Z',
    panels: ['M548 534 C520 508 486 506 486 532 C486 556 522 558 548 540 C574 558 612 556 612 532 C612 506 576 508 548 534 Z'],
    seams: ['M134 492 C200 544 310 566 430 550', 'M118 560 C122 590 122 620 120 644'],
    folds: ['M590 560 C630 570 660 590 680 616', 'M300 580 C380 596 440 596 500 586'],
  }),
  bag: () => ({
    body: 'M190 470 C200 440 226 426 260 426 L540 426 C574 426 600 440 610 470 C632 560 644 660 640 740 C636 776 612 792 576 792 L224 792 C188 792 164 776 160 740 C156 660 168 560 190 470 Z',
    handle: 'M250 440 C262 240 320 140 400 140 C480 140 538 240 550 440',
    panels: ['M190 470 C200 440 226 426 260 426 L540 426 C574 426 600 440 610 470 C618 520 622 560 616 590 C560 640 480 660 400 660 C320 660 240 640 184 590 C178 560 182 520 190 470 Z'],
    buttons: [[400, 640]],
    seams: ['M170 740 C176 770 196 778 226 778 L574 778 C604 778 624 770 630 740'],
    folds: ['M220 660 C210 700 214 740 230 770', 'M580 660 C590 700 586 740 570 770'],
  }),
  shorts: () => ({
    body: 'M236 230 L564 230 C580 300 600 400 620 640 L436 664 C430 580 418 500 400 440 C382 500 370 580 364 664 L180 640 C200 400 220 300 236 230 Z',
    panels: ['M236 230 L564 230 L572 274 L228 274 Z'],
    seams: ['M400 274 L400 440', 'M232 286 C250 340 232 380 208 396', 'M568 286 C550 340 568 380 592 396', 'M183 616 L365 640', 'M435 640 L617 616', 'M376 262 C370 320 366 340 360 372', 'M424 262 C430 320 436 340 434 360'],
    folds: ['M280 400 C270 480 250 560 260 630', 'M520 400 C530 480 550 560 540 630'],
  }),
  coat: () => ({
    body: 'M304 74 L400 112 L496 74 L570 104 C640 140 664 240 680 350 L722 760 L632 780 L600 440 C610 620 622 780 634 936 C480 952 320 952 166 936 C178 780 190 620 200 440 L168 780 L78 760 L120 350 C136 240 160 140 230 104 Z',
    inner: 'M338 88 L400 330 L462 88 L400 112 Z',
    panels: ['M304 74 L340 84 L396 340 L384 372 L262 230 L300 206 L274 176 Z', 'M496 74 L460 84 L404 340 L416 372 L538 230 L500 206 L526 176 Z', 'M228 620 L340 628 L338 656 L227 648 Z', 'M572 620 L460 628 L462 656 L573 648 Z'],
    seams: ['M400 350 L408 942', 'M230 104 C210 210 202 320 200 440', 'M570 104 C590 210 598 320 600 440', 'M90 700 L170 716', 'M710 700 L630 716'],
    buttons: [[380, 440], [380, 560], [380, 680]],
    folds: ['M250 420 C270 560 240 740 236 920', 'M550 420 C530 560 560 740 564 920', 'M140 380 C160 480 130 580 130 680', 'M660 380 C640 480 670 580 670 680', 'M480 700 C490 780 500 860 504 930'],
  }),
  jacket: () => ({
    body: 'M296 126 L400 164 L504 126 L578 154 C648 188 672 280 688 390 L728 780 L636 802 L606 490 C608 590 606 690 602 780 L198 780 C194 690 192 590 194 490 L164 802 L72 780 L112 390 C128 280 152 188 222 154 Z',
    inner: 'M332 136 L400 166 L468 136 C440 120 360 120 332 136 Z',
    panels: ['M296 126 L332 118 L400 172 L350 248 L284 152 Z', 'M504 126 L468 118 L400 172 L450 248 L516 152 Z', 'M250 350 L360 350 L354 450 L306 470 L256 450 Z', 'M550 350 L440 350 L446 450 L494 470 L544 450 Z', 'M198 728 L602 728 L602 780 L198 780 Z'],
    cuffs: ['M78 728 L170 748 L164 802 L72 780 Z', 'M722 728 L630 748 L636 802 L728 780 Z'],
    seams: ['M386 186 L386 780', 'M414 186 L414 780', 'M214 330 L382 330', 'M418 330 L586 330', 'M256 378 L356 378', 'M444 378 L544 378', 'M300 470 L282 728', 'M500 470 L518 728', 'M222 154 C206 250 196 360 194 490', 'M578 154 C594 250 604 360 606 490'],
    buttons: [[400, 260], [400, 360], [400, 460], [400, 560], [400, 660], [400, 755], [306, 382], [494, 382]],
    folds: ['M236 500 C250 580 230 660 236 720', 'M564 500 C550 580 570 660 564 720', 'M136 420 C156 520 122 620 122 700', 'M664 420 C644 520 678 620 678 700'],
  }),
  coach: () => ({
    body: 'M300 112 L400 148 L500 112 L580 142 C654 178 680 276 696 388 L738 806 L644 828 L612 500 C616 620 618 740 614 858 C470 872 330 872 186 858 C182 740 184 620 188 500 L156 828 L62 806 L104 388 C120 276 146 178 220 142 Z',
    inner: 'M332 122 L400 150 L468 122 C440 106 360 106 332 122 Z',
    panels: ['M300 112 L332 104 L400 156 L344 234 L280 142 Z', 'M500 112 L468 104 L400 156 L456 234 L520 142 Z'],
    cuffs: ['M66 770 L162 792 L156 828 L62 806 Z', 'M734 770 L638 792 L644 828 L738 806 Z'],
    seams: ['M380 172 L380 866', 'M420 172 L420 866', 'M220 142 C200 250 190 360 188 500', 'M580 142 C600 250 610 360 612 500', 'M246 640 L286 750', 'M554 640 L514 750', 'M187 832 C330 846 470 846 613 832'],
    buttons: [[400, 220], [400, 340], [400, 460], [400, 580], [400, 700], [400, 815]],
    folds: ['M240 440 C280 520 250 600 270 700', 'M560 440 C520 540 550 620 530 720', 'M130 420 C156 540 118 640 116 730', 'M670 420 C644 540 682 640 684 730', 'M340 500 C320 600 350 700 330 820'],
  }),
  sneaker: () => ({ shoe: true,
    body: 'M96 560 C92 500 104 446 120 410 C160 420 214 420 250 404 C300 452 372 492 460 510 C560 530 664 548 700 610 C708 634 706 650 700 660 L104 660 C96 626 96 590 96 560 Z',
    sole: 'M92 640 L706 640 C716 668 704 700 672 702 L130 702 C98 702 88 672 92 640 Z', soleHex: '#e6e2d8',
    inner: 'M120 410 C160 432 214 430 250 404 C210 386 156 388 120 410 Z',
    panels: ['M96 560 C92 500 104 446 120 410 L150 416 C142 470 146 520 160 560 Z', 'M470 512 C560 530 664 548 700 610 L704 640 L520 640 C500 590 480 550 470 512 Z'],
    seams: ['M250 404 C262 470 250 540 226 640', 'M290 440 C330 500 340 560 336 640', 'M296 446 L262 486', 'M334 470 L296 512', 'M376 490 L336 536', 'M420 502 L378 552'],
    folds: ['M520 560 C560 570 600 580 640 606'],
  }),
  boot: () => ({ shoe: true,
    body: 'M150 250 C210 266 290 266 344 250 C346 330 350 400 366 450 C410 500 520 520 610 548 C676 568 700 604 702 652 L140 652 C134 520 152 380 150 250 Z',
    sole: 'M136 640 L704 640 C710 664 704 684 690 686 L296 686 L290 708 L140 708 Z', soleHex: '#241a15',
    inner: 'M150 250 C210 266 290 266 344 250 C290 236 206 236 150 250 Z',
    panels: ['M222 262 L292 262 C290 330 284 390 262 440 C240 390 226 330 222 262 Z'],
    seams: ['M366 450 C330 520 300 590 300 650', 'M170 560 C200 590 250 600 300 596'],
    folds: ['M376 470 C400 500 390 530 410 560', 'M420 496 C440 520 436 540 450 566', 'M170 300 C180 400 160 480 164 560'],
  }),
  loafer: () => ({ shoe: true,
    body: 'M110 520 C112 486 124 460 144 446 C200 470 260 476 320 462 C360 476 400 470 440 480 C560 500 680 540 704 600 C712 626 708 644 700 654 L116 654 C108 610 106 560 110 520 Z',
    sole: 'M106 642 L706 642 C712 662 706 680 690 682 L290 682 L284 704 L112 704 Z', soleHex: '#17161a',
    inner: 'M144 446 C200 470 260 476 320 462 C270 438 200 430 144 446 Z',
    panels: ['M330 464 C372 470 420 474 452 484 C446 540 430 590 400 640 L310 640 C336 590 344 530 330 464 Z'],
    seams: ['M452 500 C540 516 620 540 660 590', 'M356 540 C380 530 410 530 434 540', 'M352 556 C380 546 406 546 430 556', 'M150 470 C146 520 150 570 160 640'],
    folds: ['M500 530 C560 546 600 560 640 590'],
  }),
  cap: () => ({
    body: 'M150 560 C140 380 250 270 400 270 C550 270 660 380 650 560 C600 540 500 528 400 528 C300 528 200 540 150 560 Z M150 556 C210 520 590 520 650 556 C700 600 716 660 700 704 C600 650 200 650 100 704 C84 660 100 600 150 556 Z',
    panels: ['M150 556 C210 520 590 520 650 556 C700 600 716 660 700 704 C600 650 200 650 100 704 C84 660 100 600 150 556 Z'],
    seams: ['M400 270 L400 528', 'M290 296 C250 370 246 450 252 534', 'M510 296 C550 370 554 450 548 534', 'M128 640 C240 590 560 590 672 640', 'M120 664 C240 612 560 612 680 664', 'M112 686 C240 634 560 634 688 686'],
    buttons: [[400, 272]],
    folds: ['M200 420 C230 400 240 380 250 350', 'M600 420 C570 400 560 380 550 350'],
  }),
  tote: () => ({
    body: 'M170 360 L630 360 C640 540 648 720 650 900 C480 914 320 914 150 900 C152 720 160 540 170 360 Z',
    handle: 'M280 400 C284 190 320 90 400 90 C480 90 516 190 520 400',
    seams: ['M168 396 L632 396', 'M262 366 L298 366 L298 430 L262 430 Z', 'M502 366 L538 366 L538 430 L502 430 Z'],
    folds: ['M220 460 C240 600 210 740 220 880', 'M580 460 C560 600 590 740 580 880', 'M190 820 C300 800 500 840 610 810'],
  }),
  scarf: () => ({ knit: true,
    body: 'M250 180 C330 120 470 120 550 180 C590 220 580 290 530 320 C520 340 512 360 512 390 L540 860 L420 872 L398 420 L370 900 L246 888 L290 380 C286 350 276 334 262 316 C216 280 214 220 250 180 Z',
    inner: 'M310 222 C360 186 440 186 490 222 C440 252 360 252 310 222 Z',
    seams: ['M262 316 C350 350 440 350 530 320', 'M398 420 C392 390 396 370 404 344'],
    folds: ['M320 420 C310 560 296 720 290 860', 'M470 400 C478 560 486 720 494 850', 'M280 250 C340 310 460 310 520 250'],
    fringe: [[250, 888, 120, 13], [424, 870, 112, 12]],
  }),
};

/** Prints drawn from pattern-cutting marks. Centred on 0,0 in a box about 200 wide. */

function draw(type, hex, { pattern, hex2, pad } = {}) {
  const g = G[type]();
  const l = lum(hex);
  const seam = l > 0.35 ? dark(hex, 0.34) : light(hex, 0.2);
  const deep = dark(hex, l > 0.5 ? 0.28 : 0.5);
  const texture = pattern === 'texture' || g.knit;
  let stripes = '';
  if (pattern === 'stripe') for (let y = 250; y < 820; y += 46) stripes += `<path d="M40 ${y} C250 ${y + 14} 550 ${y + 14} 760 ${y}" stroke="${hex2}" stroke-width="13" fill="none"/>`;
  let ribs = '';
  if (g.knit) for (let x = 60; x < 750; x += 15) ribs += `<path d="M${x} 100 V930" stroke="${deep}" stroke-opacity=".3" stroke-width="4"/>`;
  const fringe = (g.fringe ?? []).map(([x, y, w, n]) => Array.from({ length: n }, (_, i) => `<path d="M${x + (i * w) / (n - 1)} ${y - 6} v${38 + (i % 3) * 4}" stroke="${hex}" stroke-width="5" stroke-linecap="round"/>`).join('')).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
<defs>
  <clipPath id="b"><path d="${g.body}"/></clipPath>
  <linearGradient id="s" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="${l > 0.7 ? 0.35 : 0.13}"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="${l > 0.7 ? 0.12 : 0.28}"/></linearGradient>
  <filter id="soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="13"/></filter>
  <filter id="edge" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="9"/></filter>
  <filter id="drop" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="16"/></filter>
  <filter id="cloth" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="${texture ? '0.5 0.32' : '0.85'}" numOctaves="2" seed="4"/><feColorMatrix values="0 0 0 0 ${l > 0.5 ? 0 : 1}  0 0 0 0 ${l > 0.5 ? 0 : 1}  0 0 0 0 ${l > 0.5 ? 0 : 1}  0.9 0 0 0 ${texture ? -0.3 : -0.36}"/></filter>
</defs>
${pad ? `<rect width="${W}" height="${H}" fill="${pad}"/>` : ''}
<path d="${g.body}" transform="translate(6 16)" fill="#000" opacity="${pad ? 0.2 : 0.34}" filter="url(#drop)"/>
${g.handle ? `<path d="${g.handle}" fill="none" stroke="${deep}" stroke-width="32"/><path d="${g.handle}" fill="none" stroke="${dark(hex, 0.06)}" stroke-width="28"/>` : ''}
${fringe}
${g.sole ? `<path d="${g.sole}" fill="${g.soleHex}"/><path d="${g.sole}" fill="url(#s)"/>` : ''}
<path d="${g.body}" fill="${hex}"/>
<g clip-path="url(#b)">
  ${stripes}${ribs}
  <rect width="${W}" height="${H}" fill="url(#s)"/>
  ${(g.folds ?? []).map((f) => `<path d="${f}" fill="none" stroke="#000" stroke-opacity="${l > 0.7 ? 0.13 : 0.34}" stroke-width="24" stroke-linecap="round" filter="url(#soft)"/><path d="${f}" transform="translate(-20 -5)" fill="none" stroke="#fff" stroke-opacity="${l > 0.7 ? 0.5 : 0.11}" stroke-width="16" stroke-linecap="round" filter="url(#soft)"/>`).join('')}
  ${(g.panels ?? []).map((p) => `<path d="${p}" fill="${light(hex, 0.045)}" fill-opacity=".75"/><path d="${p}" fill="none" stroke="${seam}" stroke-opacity=".75" stroke-width="2.4"/>`).join('')}
  ${(g.cuffs ?? []).map((p) => `<path d="${p}" fill="${dark(hex, 0.12)}"/><path d="${p}" fill="none" stroke="${seam}" stroke-opacity=".6" stroke-width="2"/>`).join('')}
  ${g.rib ? `<path d="${g.rib}" fill="${dark(hex, 0.1)}"/><path d="${g.rib}" fill="none" stroke="${seam}" stroke-opacity=".7" stroke-width="2"/>` : ''}
  ${g.inner ? `<path d="${g.inner}" fill="${deep}"/>` : ''}
  ${(g.seams ?? []).map((p) => `<path d="${p}" fill="none" stroke="${seam}" stroke-opacity=".8" stroke-width="2.4"/><path d="${p}" transform="translate(5 2)" fill="none" stroke="${seam}" stroke-opacity=".38" stroke-width="1.6" stroke-dasharray="7 5"/>`).join('')}
  <path d="${g.body}" fill="none" stroke="#000" stroke-opacity="${l > 0.7 ? 0.3 : 0.6}" stroke-width="24" filter="url(#edge)"/>
  <rect width="${W}" height="${H}" filter="url(#cloth)" opacity="${texture ? 0.3 : 0.16}"/>
</g>
<path d="${g.body}" fill="none" stroke="${l > 0.35 ? dark(hex, 0.3) : light(hex, 0.16)}" stroke-width="1.6" stroke-opacity=".8"/>
${(g.buttons ?? []).map(([x, y]) => `<circle cx="${x}" cy="${y}" r="7.5" fill="${l > 0.5 ? light(hex, 0.3) : light(hex, 0.18)}" stroke="${seam}" stroke-width="1.8"/><circle cx="${x - 2}" cy="${y}" r="1.2" fill="${deep}"/><circle cx="${x + 2}" cy="${y}" r="1.2" fill="${deep}"/>`).join('')}
</svg>`;
}

const out = (dir) => { mkdirSync(`public/${dir}`, { recursive: true }); return `public/${dir}`; };
// Starter pieces are cut to their edges, the same as a real cut-out photo.
const saveCut = async (svg, file) => sharp(await sharp(Buffer.from(svg)).trim({ threshold: 40 }).toBuffer()).webp({ quality: 80, alphaQuality: 90, effort: 6 }).toFile(file);
const save = (svg, file, quality = 84) => sharp(Buffer.from(svg)).webp({ quality, alphaQuality: 90, effort: 6 }).toFile(file);

const jobs = [];
for (const s of data.starter) jobs.push(saveCut(draw(s.draw, s.hex, { pattern: s.pattern, hex2: s.hex2 }), `${out('samples/starter')}/${s.id}.webp`));
// Shop pictures: the print files laid on drawn garments. The print files are private, so without them the committed pictures stay.
const BOX = { tee: [0.31, 0.25, 0.38, 0.46], hoodie: [0.335, 0.33, 0.33, 0.28], sweat: [0.32, 0.27, 0.36, 0.45], tote: [0.29, 0.44, 0.42, 0.38] };
const onGarment = async (s, hex, name) => {
  const [x, y, w, h] = BOX[s.draw];
  const print = await sharp(`artwork/print/${s.motif}.png`).resize(Math.round(w * W), Math.round(h * H), { fit: 'inside' }).toBuffer({ resolveWithObject: true });
  const cut = await sharp(Buffer.from(draw(s.draw, hex))).composite([{ input: print.data, left: Math.round((x + w / 2) * W - print.info.width / 2), top: Math.round(y * H) }]).png().toBuffer();
  await sharp(cut).webp({ quality: 86, alphaQuality: 90, effort: 6 }).toFile(`${name}-cutout.webp`);
  await sharp(cut).flatten({ background: '#EAEAE5' }).webp({ quality: 84, effort: 6 }).toFile(`${name}-front.webp`);
};
for (const s of data.store) {
  if (!existsSync(`artwork/print/${s.motif}.png`)) continue;
  for (const [color, hex] of s.colors) jobs.push(onGarment(s, hex, `${out('samples/store')}/liyo-${s.slug}-${slug(color)}`));
}
const blanks = { tee: ['Black', 'White', 'Navy', 'Orchid', 'Blossom'], hoodie: ['Black', 'Stone', 'Navy'], sweat: ['Charcoal', 'Olive', 'Light Pink'], tote: ['Natural', 'Black'] };
const hexes = { Black: '#1a1a1d', White: '#f2f1ed', Navy: '#202b45', Stone: '#b7ab97', Charcoal: '#37373c', Olive: '#555a3e', Natural: '#ddd2bb', Orchid: '#cbb7e2', Blossom: '#f3cbd6', 'Light Pink': '#f5d2dc' };
for (const [type, colors] of Object.entries(blanks)) for (const c of colors) jobs.push(save(draw(type, hexes[c]), `${out('samples/blanks')}/${type}-${slug(c)}.webp`));

// App mark: two facing garment halves meeting on a centre seam. "Every piece, paired."
const mark = (a, b, scale) => `<g transform="translate(256 256) scale(${scale}) translate(-256 -256)"><path d="M244 112 L204 112 L96 176 L128 256 L168 238 L168 400 L244 400 Z" fill="${a}"/><path d="M268 112 L308 112 L416 176 L384 256 L344 238 L344 400 L268 400 Z" fill="${b}"/></g>`;
const icon = (inner, bg) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${bg ? `<rect width="512" height="512" fill="${bg}"/>` : ''}${inner}</svg>`;
out('icons');
for (const size of [192, 512]) {
  jobs.push(sharp(Buffer.from(icon(mark('#F4F4F0', '#C8B9A6', 1), '#09090B'))).resize(size).png().toFile(`public/icons/icon-${size}.png`));
  jobs.push(sharp(Buffer.from(icon(mark('#F4F4F0', '#C8B9A6', 0.74), '#09090B'))).resize(size).png().toFile(`public/icons/maskable-${size}.png`));
  jobs.push(sharp(Buffer.from(icon(mark('#fff', '#fff', 0.8)))).resize(size).png().toFile(`public/icons/mono-${size}.png`));
}
jobs.push(sharp(Buffer.from(icon(mark('#F4F4F0', '#C8B9A6', 0.84), '#09090B'))).resize(180).png().toFile('public/icons/apple-touch-icon.png'));
jobs.push(sharp(Buffer.from(icon(mark('#F4F4F0', '#C8B9A6', 1), '#09090B'))).resize(48).png().toFile('public/favicon.png'));
await Promise.all(jobs);

// Social card: a paired outfit on the split pad.
const piece = async (svg, h) => sharp(Buffer.from(svg)).resize({ height: h }).png().toBuffer();
const pick = (id) => { const s = data.starter.find((x) => x.id === id); return draw(s.draw, s.hex, { pattern: s.pattern, hex2: s.hex2 }); };
await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><rect width="600" height="630" fill="#1C1C21"/><rect x="600" width="600" height="630" fill="#EAEAE5"/></svg>'))
  .composite([
    { input: await piece(pick('smp-coat-camel'), 560), left: 70, top: 35 },
    { input: await piece(pick('smp-trouser-black'), 560), left: 680, top: 35 },
  ])
  .jpeg({ quality: 86 })
  .toFile('public/og.jpg');
console.log(`Wrote ${jobs.length + 1} images.`);
