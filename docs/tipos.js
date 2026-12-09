(() => {
  'use strict';

  // El dibujo usa Y hacia abajo. La línea base está en 760 de un em de 1000.
  const BASE = 760;
  const TAU = 2 * Math.PI;
  const mezcla = (a, b, t) => a + (b - a) * t;
  const limita = (v, a, b) => Math.max(a, Math.min(b, v));
  const m = (x, y) => ['M', x, y];
  const l = (x, y) => ['L', x, y];
  const c = (x1, y1, x2, y2, x, y) => ['C', x1, y1, x2, y2, x, y];
  const z = ['Z'];
  const dibujo = texto => texto.trim().split(/\s*(?=[MLCZ])/).map(tramo =>
    [tramo[0], ...tramo.slice(1).trim().split(/\s+/).filter(Boolean).map(Number)]);
  const pol = (...pts) => [m(...pts[0]), ...pts.slice(1).map(pt => l(...pt)), z];
  const caja = (x, y, w, h) => pol([x, y], [x + w, y], [x + w, y + h], [x, y + h]);
  const mueve = (tramos, fx, fy) => tramos.map(([op, ...v]) => {
    for (let i = 0; i < v.length; i += 2) [v[i], v[i + 1]] = [fx(v[i], v[i + 1]), fy(v[i], v[i + 1])];
    return [op, ...v];
  });
  const gira = (tramos, x, y) => mueve(tramos, px => x - px, (_, py) => y - py);
  function refleja(tramos, x) {
    const reflejo = [];
    let vuelta, punto;
    for (const [op, ...v] of mueve(tramos, px => x - px, (_, py) => py)) {
      if (op === 'M') {
        vuelta = [];
        punto = v;
      } else if (op === 'Z') reflejo.push(m(...punto), ...vuelta.reverse(), z);
      else {
        vuelta.push(op === 'C' ? c(v[2], v[3], v[0], v[1], ...punto) : l(...punto));
        punto = v.slice(-2);
      }
    }
    return reflejo;
  }
  const ovalo = (x, y, rx, ry, k = .552285, hueco = false) => {
    const s = hueco ? -1 : 1;
    return [m(x + rx, y), c(x + rx, y + s * ry * k, x + rx * k, y + s * ry, x, y + s * ry),
      c(x - rx * k, y + s * ry, x - rx, y + s * ry * k, x - rx, y),
      c(x - rx, y - s * ry * k, x - rx * k, y - s * ry, x, y - s * ry),
      c(x + rx * k, y - s * ry, x + rx, y - s * ry * k, x + rx, y), z];
  };
  const arco = (x, y, rx, ry, a, b) => {
    const n = Math.ceil(Math.abs(b - a) / (Math.PI / 2));
    const paso = (b - a) / n;
    const tramos = [m(x + rx * Math.cos(a), y + ry * Math.sin(a))];
    for (let i = 0; i < n; i++) {
      const u = a + i * paso, v = u + paso;
      const k = 4 / 3 * Math.tan(paso / 4);
      const cu = Math.cos(u), su = Math.sin(u), cv = Math.cos(v), sv = Math.sin(v);
      tramos.push(c(x + rx * (cu - k * su), y + ry * (su + k * cu),
        x + rx * (cv + k * sv), y + ry * (sv - k * cv), x + rx * cv, y + ry * sv));
    }
    return tramos;
  };
  const sector = (x, y, rx, ry, ix, iy, a, b) => {
    const exterior = arco(x, y, rx, ry, a, b);
    const interior = arco(x, y, ix, iy, b, a);
    interior[0][0] = 'L';
    return [...exterior, ...interior, z];
  };
  const redonda = (x, y, w, h, r) => {
    if (r <= 0) return caja(x, y, w, h);
    r = Math.min(r, w / 2, h / 2);
    const e = (1 - .552285) * r, a = x + w, b = y + h;
    return [m(x + r, y), l(a - r, y), c(a - e, y, a, y + e, a, y + r), l(a, b - r),
      c(a, b - e, a - e, b, a - r, b), l(x + r, b), c(x + e, b, x, b - e, x, b - r),
      l(x, y + r), c(x, y + e, x + e, y, x + r, y), z];
  };

  const G = {
    A: [813, 'M24 760 C24 483 117 212 292 70 C326 42 369 23 408 23 C456 23 493 41 527 69 C703 214 789 476 789 760 L460 760 L460 656 L350 656 L350 760 Z M454 524 C454 494 432 478 406 478 C380 478 357 495 357 524 C357 554 380 570 406 570 C432 570 454 554 454 524 Z'],
    B: [767, 'M30 760 L30 24 L426 24 C615 24 710 95 710 228 C710 300 674 352 617 375 C697 402 740 462 740 548 C740 683 635 760 444 760 Z M453 273 C453 249 438 237 406 237 L345 237 L345 309 L406 309 C438 309 453 296 453 273 Z M474 512 C474 483 456 470 422 470 L345 470 L345 554 L422 554 C456 554 474 539 474 512 Z'],
    C: [798, 'M767 235 L474 359 C456 327 430 319 406 319 C367 319 342 345 342 390 C342 434 368 461 408 461 C438 461 463 446 475 422 L773 562 C725 689 593 772 404 772 C178 772 21 616 21 390 C21 163 171 11 410 11 C571 11 706 90 767 235 Z'],
    D: [822, 'M30 24 L387 24 C660 24 797 156 797 393 C797 633 643 760 392 760 L30 760 Z M356 293 L356 481 L392 481 C445 481 475 447 475 390 C475 332 448 293 392 293 Z'],
    E: [686, 'M28 24 L659 24 L659 276 L371 276 L371 320 L637 320 L637 472 L371 472 L371 514 L659 514 L659 760 L28 760 Z'],
    F: [666, 'M26 24 L640 24 L640 309 L369 309 L369 348 L623 348 L623 616 L369 616 L369 760 L26 760 Z'],
    G: [827, 'M786 229 L475 355 C460 332 437 321 411 321 C372 321 346 349 346 391 C346 434 370 462 407 462 C429 462 448 455 460 443 C467 436 462 428 454 428 L418 428 C408 428 401 421 401 410 L401 388 C401 377 408 370 419 370 L798 370 C804 391 805 411 805 432 C805 645 655 774 418 774 C178 774 22 628 22 391 C22 162 177 10 415 10 C584 10 721 91 786 229 Z'],
    I: [388, 'M33 24 L354 24 L354 122 L33 122 Z M33 164 L354 164 L354 760 L33 760 Z'],
    J: [676, 'M281 24 L648 24 L648 450 C648 659 544 774 328 774 C199 774 77 733 17 646 L160 373 C192 414 223 434 251 434 C273 434 281 419 281 393 Z'],
    K: [805, 'M29 24 L374 24 L374 264 L504 24 L779 24 L639 359 L784 760 L448 760 L374 544 L374 760 L29 760 Z'],
    L: [640, 'M30 24 L355 24 L355 469 L615 469 L615 760 L30 760 Z'],
    M: [1046, 'M27 760 L27 24 L284 24 L292 71 C333 31 378 14 433 14 C507 14 558 43 587 98 C623 47 693 14 766 14 C939 14 1019 137 1019 340 L1019 760 L728 760 L728 413 C728 376 719 353 695 353 C671 353 661 377 661 413 L661 760 L388 760 L388 413 C388 376 378 353 353 353 C328 353 319 379 319 413 L319 760 Z'],
    P: [740, 'M29 24 L403 24 C605 24 716 130 716 324 C716 504 610 593 420 593 L359 593 L359 760 L29 760 Z M470 310 C470 277 451 259 416 259 L359 259 L359 361 L415 361 C450 361 470 343 470 310 Z'],
    Q: [844, 'M409 9 C642 9 799 154 799 391 C799 471 779 540 746 597 L821 693 L681 800 L610 727 C549 757 491 773 409 773 C177 773 22 628 22 391 C22 152 172 9 409 9 Z M465 392 C465 351 440 326 407 326 C373 326 350 351 350 392 C350 434 374 457 407 457 C441 457 465 433 465 392 Z'],
    R: [788, 'M29 24 L422 24 C626 24 732 119 732 295 C732 406 686 483 608 520 L770 760 L432 760 L354 600 L354 760 L29 760 Z M478 290 C478 261 457 243 421 243 L354 243 L354 337 L421 337 C458 337 478 319 478 290 Z'],
    S: [741, 'M719 183 L506 319 C469 285 423 264 380 264 C355 264 337 272 337 285 C337 302 370 312 424 318 C621 341 720 406 720 541 C720 691 589 775 379 775 C213 775 86 726 18 641 L226 493 C270 525 332 550 377 550 C405 550 424 541 424 528 C424 511 395 505 344 500 C148 481 38 417 38 275 C38 112 171 10 371 10 C521 10 641 67 719 183 Z'],
    T: [732, 'M18 24 L714 24 L714 343 L560 343 L560 760 L172 760 L172 343 L18 343 Z'],
    U: [786, 'M28 24 L343 24 L343 385 C343 432 358 455 393 455 C428 455 443 432 443 385 L443 24 L758 24 L758 423 C758 661 639 774 393 774 C149 774 28 661 28 423 Z'],
    V: [779, 'M18 24 L353 24 L378 361 C379 380 383 389 390 389 C397 389 401 380 402 361 L427 24 L761 24 C752 277 700 501 614 666 C578 735 536 760 484 760 L295 760 C243 760 201 735 165 666 C79 501 27 277 18 24 Z'],
    W: [1046, 'M18 24 L325 24 L350 375 L363 375 L405 24 L641 24 L683 375 L696 375 L721 24 L1028 24 C1011 309 959 563 860 710 C837 744 810 760 774 760 L657 760 C600 760 556 700 523 613 C490 700 446 760 389 760 L272 760 C236 760 209 744 186 710 C87 563 35 309 18 24 Z'],
    X: [797, 'M20 24 L356 24 L398 174 L441 24 L777 24 L614 372 L779 760 L441 760 L398 604 L356 760 L18 760 L183 372 Z'],
    Y: [790, 'M16 24 L362 24 L395 241 L428 24 L774 24 C750 208 670 392 577 477 L577 760 L213 760 L213 477 C120 392 40 208 16 24 Z'],
    Z: [735, 'M25 24 L710 24 L710 301 L375 495 L710 495 L710 760 L25 760 L25 495 L340 290 L25 290 Z'],
    0: [770, 'M385 10 C614 10 746 141 746 393 C746 648 619 774 385 774 C152 774 24 643 24 393 C24 143 155 10 385 10 Z M438 393 C438 347 420 318 385 318 C351 318 332 348 332 393 C332 440 350 468 385 468 C420 468 438 442 438 393 Z'],
    1: [490, 'M16 122 L179 24 L455 24 L455 760 L140 760 L140 357 L16 357 Z'],
    2: [746, 'M29 319 C29 119 175 12 397 12 C588 12 720 110 720 280 C720 408 648 461 541 504 L720 504 L720 760 L25 760 L25 557 C45 403 263 366 380 312 C414 297 427 283 427 267 C427 251 413 241 389 241 C349 241 321 268 316 319 Z'],
    3: [742, 'M25 156 C94 61 231 12 388 12 C588 12 709 98 709 231 C709 307 674 350 623 375 C680 403 719 463 719 548 C719 697 586 773 380 773 C213 773 81 730 17 643 L215 486 C264 526 314 551 374 551 C411 551 434 539 434 515 C434 493 414 479 381 479 L301 479 L301 325 L371 325 C404 325 426 311 426 289 C426 267 408 256 373 256 C315 256 265 275 224 310 Z'],
    4: [803, 'M283 24 L649 24 L649 444 L784 444 L784 661 L649 661 L649 760 L345 760 L345 661 L19 661 L19 470 Z M345 332 L273 444 L345 444 Z'],
    5: [745, 'M62 24 L696 24 L696 256 L304 256 L295 316 C328 298 384 284 431 284 C606 284 723 373 723 522 C723 684 590 773 383 773 C205 773 86 725 19 647 L213 496 C259 535 315 558 374 558 C409 558 428 546 428 525 C428 502 405 487 372 487 C340 487 308 499 281 516 L46 391 Z'],
    6: [758, 'M727 165 L532 247 C497 218 452 199 412 199 C357 199 325 245 315 309 C356 291 402 280 460 280 C628 280 734 374 734 522 C734 675 616 773 391 773 C139 773 23 634 23 401 C23 160 168 12 415 12 C551 12 652 63 727 165 Z M444 535 C444 504 425 488 396 488 C365 488 347 506 347 535 C347 563 365 581 396 581 C425 581 444 563 444 535 Z'],
    7: [724, 'M18 24 L706 24 L706 235 C675 478 505 533 471 760 L135 760 C151 550 271 433 366 301 L18 301 Z'],
    8: [760, 'M376 11 C582 11 706 92 706 229 C706 299 679 346 627 379 C691 413 736 467 736 552 C736 698 610 774 379 774 C149 774 24 699 24 553 C24 468 68 413 132 379 C82 345 56 299 56 229 C56 95 178 11 376 11 Z M426 246 C426 223 408 211 379 211 C350 211 332 224 332 246 C332 269 350 282 379 282 C408 282 426 268 426 246 Z M439 529 C439 501 415 487 379 487 C343 487 321 502 321 529 C321 556 343 571 379 571 C415 571 439 555 439 529 Z'],
    N: [748, 'M28 760 L28 24 L312 24 L320 68 C363 30 414 15 475 15 C630 15 721 120 721 334 L721 760 L405 760 L405 432 C405 389 394 365 368 365 C344 365 335 391 335 432 L335 760 Z'],
    H: [783, 'M28 760 L28 24 L336 24 L336 258 L444 258 L444 24 L755 24 L755 760 L444 760 L444 527 L336 527 L336 760 Z'],
    O: [823, 'M410 9 C644 9 801 151 801 391 C801 629 643 773 410 773 C177 773 22 629 22 391 C22 151 173 9 410 9 Z M468 391 C468 347 442 326 409 326 C375 326 351 350 351 391 C351 433 375 455 409 455 C442 455 468 433 468 391 Z']
  };
  // Ajustes de los puntos de control del máster ligero. La silueta exterior conserva su avance.
  const aligera = {
    C: (x,y) => [x > 325 && x < 500 ? -51 : 0, x > 325 ? (y < 390 && y >= 235 ? -51 : y > 391 && y <= 562 ? 51 : 0) : 0],
    E: (x,y) => [x === 371 ? -112 : 0, ({276:-77,320:43,472:-38,514:71})[y] || 0],
    F: (x,y) => [x === 369 ? -114 : 0, ({309:-94,348:35,616:-65})[y] || 0],
    G: (x,y) => [x >= 346 && x <= 475 && y >= 321 && y <= 462 ? -47 : 0, 0],
    H: (x,y) => [x === 336 ? -125 : x === 444 ? 125 : 0, y === 258 ? 78 : y === 527 ? -78 : 0],
    I: (x,y) => [x === 33 ? 51 : -51, y === 122 ? -28 : y === 164 ? 56 : 0],
    J: (x,y) => [x >= 160 && x <= 281 ? 133 : 0, x >= 160 && x <= 281 && y >= 373 ? 92 : 0],
    K: (x,y) => [x === 374 ? -116 : x === 639 ? -109 : x === 448 ? 67 : x === 504 ? 63 : 0, 0],
    L: (x,y) => [x === 355 ? -125 : 0, y === 469 ? 122 : 0],
    M: (x,y) => [y >= 353 && x > 305 && x < 735 ? (x < 365 || (x >= 655 && x < 696) ? -48 : 47) : 0,
      y >= 353 && y <= 413 ? -110 : 0],
    N: (x,y) => [y >= 365 && x >= 335 && x <= 405 ? (x < 369 ? -65 : 65) : 0, y >= 365 && y <= 432 ? -132 : 0],
    S: (x,y) => [x >= 330 && x <= 424 && y >= 264 && y <= 318 ? -115 : x >= 332 && x <= 424 && y >= 500 && y <= 550 ? 115 : 0, 0],
    T: (x,y) => [x === 172 ? 129 : x === 560 ? -129 : 0, y === 343 ? -135 : 0],
    U: (x,y) => [x >= 343 && x <= 443 && y <= 455 ? (x - 393) * 2 : 0, x >= 343 && x <= 443 && y >= 385 && y <= 455 ? 140 : 0],
    V: (x,y) => [x >= 353 && x <= 427 ? (x - 390) * 2.42 : 0, x >= 353 && x <= 427 && y >= 361 && y <= 389 ? 168 : 0],
    W: (x,y) => [y <= 375 && x >= 325 && x <= 721 ? (x < 523 ? x-364 : x-684) : 0, y === 375 ? 146 : 0],
    X: (x,y) => [y === 24 || y === 760 ? (x === 356 ? -72 : x === 441 ? 72 : 0) : 0,
      y === 174 ? 90 : y === 604 ? -90 : 0],
    Y: (x,y) => [x === 362 ? -104 : x === 428 ? 104 : x === 213 ? 109 : x === 577 ? -109 : 0,
      y === 241 ? 136 : 0],
    Z: (x,y) => [x === 375 ? 85 : x === 340 ? -85 : 0, y === 301 || y === 290 ? -90 : y === 495 ? 75 : 0]
  };
  const mastersGorda = new Map();
  function preparaGorda(letra, glifo) {
    const [avance, fuente] = glifo;
    const contornos = fuente.match(/M[^M]+/g).map(dibujo);
    const base = contornos.flat();
    const desplazamientos = [];
    for (const [i, contorno] of contornos.entries()) {
      if (i === 0 || letra === 'I') {
        const master = aligera[letra];
        for (const tramo of contorno) {
          const delta = [];
          for (let j = 1; j < tramo.length; j += 2) delta.push(...(master?.(tramo[j], tramo[j+1]) || [0,0]));
          desplazamientos.push(delta);
        }
      } else {
        const {x0, x1, y0, y1} = cajaTinta([contorno]);
        const x = (x0+x1)/2, y = (y0+y1)/2;
        const escala = 'OQ0ADP'.includes(letra) ? 1.78 : 1.23;
        for (const tramo of contorno) {
          const delta = [];
          for (let j = 1; j < tramo.length; j += 2) delta.push((tramo[j]-x)*escala,(tramo[j+1]-y)*escala);
          desplazamientos.push(delta);
        }
      }
    }
    const máster = {avance, base, desplazamientos};
    mastersGorda.set(letra, máster);
    return máster;
  }
  function gorda(letra, peso) {
    if (letra === '9') {
      const [avance, [contorno]] = gorda('6', peso);
      return [avance, [gira(contorno, avance, 785)]];
    }
    const glifo = G[letra];
    if (!glifo) return undefined;
    const {avance, base, desplazamientos} = mastersGorda.get(letra) || preparaGorda(letra, glifo);
    const delta = .72 - peso;
    if (delta === 0) return [avance,[base]];
    const contorno = base.map((tramo,i) => {
      const ajuste = desplazamientos[i], v = [tramo[0]];
      for (let j=1;j<tramo.length;j++) v.push(tramo[j]+delta*ajuste[j-1]);
      return v;
    });
    return [avance,[contorno]];
  }

  function modulo(letra, peso, redondez) {
    // Las piezas comparten una retícula y dejan 22 u en el encuentro.
    const corte = 22;
    const t = mezcla(128, 264, peso), h = t * .88, s = t * .84;
    const k = mezcla(.89, .552285, redondez);
    const radio = mezcla(9, 53, redondez);
    const hueco = mezcla(.74, 0, peso);
    const p = Math.PI;
    const b = (x, y, w, alto) => redonda(x, y, w, alto, radio);
    const v = (x = 26, y = 24, piso = 760, ancho = t) => b(x, y, ancho, piso-y);
    const hor = (x,y,w,alto = h) => b(x,y,w,alto);
    const disco = (x,y,rx,ry,apertura = hueco) => [
      ...ovalo(x,y,rx,ry,k), ...(apertura > 0 ? ovalo(x,y,rx*apertura,ry*apertura,k,true) : [])];
    // Medio disco con su borde recto en la línea de ensamble. El ojo queda dentro de la pieza.
    const D = (x, y, rx, ry, apertura = hueco) => {
      const afuera = [m(x,y-ry), c(x+rx*k,y-ry,x+rx,y-ry*k,x+rx,y),
        c(x+rx,y+ry*k,x+rx*k,y+ry,x,y+ry), z];
      if (apertura <= 0) return afuera;
      const xc = x + rx * .42;
      return [...afuera, ...ovalo(xc,y,rx*.50*apertura,ry*apertura,k,true)];
    };
    const remate = (w, y, ancho, x = 26+t+corte) => hor(x,y,w-x-26,ancho);
    const forma = (w, puntos) => [w, [pol(...puntos)]];
    const giraCaja = (dato, y) => [dato[0], dato[1].map(q => gira(q,dato[0],y))];
    const espejo = dato => [dato[0], dato[1].map(q => refleja(q,dato[0]))];
    const encoge = (dato, fx, fy = fx) => [dato[0]*fx,
      dato[1].map(q => mueve(q,x=>x*fx,(_,y)=>760+(y-760)*fy))];
    const cuenco = (x,y,rx,ry, tx, ty) => {
      const ix = rx-tx, iy = ry-ty;
      return [m(x+rx,y), c(x+rx,y+ry*k,x+rx*k,y+ry,x,y+ry),
        c(x-rx*k,y+ry,x-rx,y+ry*k,x-rx,y), l(x-ix,y),
        c(x-ix,y+iy*k,x-ix*k,y+iy,x,y+iy), c(x+ix*k,y+iy,x+ix,y+iy*k,x+ix,y), z];
    };
    const C = (x,y,rx,ry, tx, ty) => {
      const tx1 = Math.min(rx*.85,tx), ty1 = Math.min(ry*.85,ty);
      const e = x+rx*.91, ey = ry*.49, ix = x+(rx-tx1)*.91, iy = (ry-ty1)*.49;
      return [m(e,y+ey), c(x+rx*.70,y+ry*.85,x+rx*.40,y+ry,x,y+ry),
        c(x-rx*k,y+ry,x-rx,y+ry*k,x-rx,y), c(x-rx,y-ry*k,x-rx*k,y-ry,x,y-ry),
        c(x+rx*.40,y-ry,x+rx*.70,y-ry*.85,e,y-ey), l(ix,y-iy),
        c(x+(rx-tx1)*.63,y-(ry-ty1)*.88,x+(rx-tx1)*.39,y-(ry-ty1),x,y-(ry-ty1)),
        c(x-(rx-tx1)*k,y-(ry-ty1),x-(rx-tx1),y-(ry-ty1)*k,x-(rx-tx1),y),
        c(x-(rx-tx1),y+(ry-ty1)*k,x-(rx-tx1)*k,y+(ry-ty1),x,y+(ry-ty1)),
        c(x+(rx-tx1)*.39,y+(ry-ty1),x+(rx-tx1)*.63,y+(ry-ty1)*.88,ix,y+iy), z];
    };
    const hombro = (x,y,w,piso,ancho = s) => {
      const d = Math.min(214, w*.68), centro = x+w-d;
      const barra = Math.min(ancho*.89,d*.87);
      return [m(x,y), l(centro,y), c(centro+d*k,y,x+w,y+d-d*k,x+w,y+d),
        l(x+w,piso), l(x+w-barra,piso), l(x+w-barra,y+d+ancho*.17),
        c(x+w-barra,y+d+ancho*.17-(d-barra)*k,centro+(d-barra)*k,y+ancho,x+Math.max(5,w-d),y+ancho),
        l(x,y+ancho),z];
    };
    const astaCorta = 24 + s;
    const medios = (tipo) => {
      const x = 26+t+corte, y = 24;
      if (tipo === 'D') return [732,[v(), D(x,392,706-x,373)]];
      const altura = tipo === 'B' ? 337 : 399;
      const a = [v(), D(x,y+altura/2,680-x,altura/2)];
      if (tipo === 'B') a.push(D(x,573,712-x,187));
      if (tipo === 'R') a.push(pol([x,y+altura+corte],[x+136+t*.37,y+altura+corte],
        [724,760],[724-t*1.09,760],[x,585]));
      return [tipo === 'B' ? 738 : tipo === 'R' ? 750 : 706,a];
    };
    const minúsculaConPanza = (tipo) => {
      const alta = tipo === 'b', baja = tipo === 'p', w = 583;
      const arriba = 188, abajo = 766;
      const asta = 24 + s, inclinación = 24;
      const borde = asta + corte, ancho = w - 24 - borde - inclinación;
      const panza = mueve(D(borde,477,ancho,289,mezcla(.80,.22,peso)),
        (x,y) => x + inclinación*(y-arriba)/(abajo-arriba), (_,y) => y);
      const vara = pol([24,alta ? 24 : arriba],[asta,alta ? 24 : arriba],[asta,arriba],
        [asta+inclinación,abajo],[asta+inclinación,baja ? 926 : abajo],[24,baja ? 926 : abajo]);
      return [w,[vara,panza]];
    };
    switch (letra) {
      case 'A': {
        const w=752, x=w/2, y=18;
        const base = [m(24,760),l(351,y),l(401,y),l(728,760),l(x+t*.27,760),
          l(x+t*.18,718),l(x-t*.18,718),l(x-t*.27,760),z];
        const o = mezcla(154,38,peso);
        return [w,[[...base,...pol([x,383-o*.85],[x-o,529+o*.39],[x+o,529+o*.39])]]];
      }
      case 'B': case 'D': case 'P': case 'R': return medios(letra);
      case 'C': return [714,[C(373,392,347,380,t,h)]];
      case 'E': case 'F': {
        const w = letra === 'E' ? 658 : 635;
        const barras = [v(),remate(w,24,h),remate(w-76,382-h*.44,h*.88)];
        if (letra === 'E') barras.push(remate(w,760-h,h));
        return [w,barras];
      }
      case 'G': {
        const w = 745, x = 389, y = 367, a = Math.min(147,h*.82);
        return [w,[C(382,392,356,380,t,h),pol([x,y],[719,y],[719,548],
          [719-t*.68,548],[719-t*.68,y+a],[x,y+a])]];
      }
      case 'H': return [733,[v(),v(707-t),hor(26+t+corte,392-h/2,681-2*t-2*corte,h)]];
      case 'I': return [52+t,[v()]];
      case 'J': return [639,[v(613-t,24,457-corte),cuenco(316,457,297,315,t,h)]];
      case 'K': {
        const x=26+t+corte,w=727;
        return [w,[v(),pol([x,369],[w-24-t*.93,24],[w-24,24],[x+t*.75,369]),
          pol([x,391],[x+t*.72,391],[w-24,760],[w-24-t*1.06,760],[x,535])]];
      }
      case 'L': return [601,[v(),remate(601,760-h,h)]];
      case 'M': {
        const w=933, s=t*.84, x=26+s, r=w-26-s;
        return [w,[pol([26,24],[271-t*.14,24],[w/2,337-t*.54],[662+t*.14,24],[907,24],
          [907,408],[r,408],[r,232],[548+t*.06,645],[385-t*.06,645],[x,232],[x,408],[26,408]),
          v(26,430,760,s),v(r,430,760,s)]];
      }
      case 'N': {
        const w=742, s=t*.84, x=26+s, r=w-26-s;
        return [w,[pol([26,24],[125+t*.56,24],[r,583-t*.30],[r,372],[716,372],
          [716,760],[617-t*.56,760],[x,201+t*.30],[x,412],[26,412]),
          v(r,24,350,s),v(26,434,760,s)]];
      }
      case 'O': return [803,[disco(401.5,392,375.5,381)]];
      case 'Q': return [832,[disco(401,390,375,379,Math.max(.19,hueco)),
        pol([649,715],[734,680],[808,772],[808-t*.63,791])]];
      case 'S': {
        const w=711, a=h*.78;
        const arriba = dibujo(`M24 223 C24 82 139 12 351 12 C493 12 616 66 670 177 L${670-t*.65} ${177+t*.29} C${580-t*.35} ${80+a*.62} 431 ${12+a*.63} 351 ${12+a*.63} C${162+t*.34} ${12+a*.63} ${24+t*.82} ${130+a*.39} ${24+t*.82} 224 C${24+t*.82} ${279+a*.11} ${181+t*.21} ${381-a*.55} 369 ${381-a*.55} L${612+a*.14} ${381-a*.55} L${612+a*.14} 381 L350 381 C132 381 24 337 24 223 Z`);
        return [w,[arriba,gira(arriba,w,784)]];
      }
      case 'T': return [727,[hor(26,24,675),v(363.5-t/2,24+h+corte)]];
      case 'U': return [747,[v(26,24,470-corte),v(721-t,24,470-corte), cuenco(373.5,470,347.5,303,t,h)]];
      case 'V': return forma(725,[[20,24],[20+t,24],[362,760-h*1.34],[705-t,24],[705,24],
        [428+t*.29,760],[296-t*.29,760]]);
      case 'W': return forma(982,[[22,24],[22+t*.86,24],[250,708-h*.84],[417,24],[565,24],[732,708-h*.84],
        [960-t*.86,24],[960,24],[804+t*.12,760],[649-t*.16,760],[491,242+h*.51],
        [333+t*.16,760],[178-t*.12,760]]);
      case 'X': return forma(740,[[24,24],[24+t*1.04,24],[370,373-h*.65],[716-t*1.04,24],[716,24],
        [370+t*.41,385],[716,760],[716-t*1.10,760],[370,410+h*.67],[24+t*1.10,760],[24,760],[370-t*.41,385]]);
      case 'Y': return [730,[pol([24,24],[24+t,24],[365,409-h*.72],[706-t,24],[706,24],
        [365+t*.51,464],[365-t*.51,464]),v(365-t*.51,486,760,t*1.02)]];
      case 'Z': return [704,[hor(24,24,656),pol([526-t*.23,24+h+corte],[680,24+h+corte],
        [179+t*.16,760-h-corte],[24,760-h-corte]),hor(24,760-h,656)]];
      case '0': return [727,[disco(363.5,392,337.5,381,Math.max(.22,hueco*.94))]];
      case '1': return [449,[pol([24,141],[266-t*.45,24],[266-t*.45,24+h],[24,141+h*.92]),v(288-t*.45,24,760,t*.96)]];
      case '2': {
        const w=714, y=392, a=mezcla(104,228,peso);
        const cabeza = dibujo(`M27 275 C27 102 170 12 373 12 C574 12 688 99 688 253 C688 310 662 358 615 ${y-corte} L${451-a*.28} ${y-corte} C${655-a*.39} 303 ${688-a} 293 ${688-a} 244 C${688-a} ${116+a*.52} 478 ${12+a*.84} 369 ${12+a*.84} C${197+a*.30} ${12+a*.84} ${27+a} ${127+a*.37} ${27+a} 275 Z`);
        const zanca = dibujo(`M${451-a*.28} ${y} L587 ${y} C493 479 337 499 ${139+a*.43} ${760-h} L688 ${760-h} L688 760 L26 760 L26 ${760-h*.66} C33 ${567-h*.45} 228 485 ${451-a*.28} ${y} Z`);
        return [w,[cabeza,zanca]];
      }
      case '3': {
        const w=709, a=h*.86;
        const alto = dibujo(`M28 137 C105 57 223 12 373 12 C561 12 681 81 681 211 C681 318 612 379 481 379 L278 379 L278 ${379-a*.71} L389 ${379-a*.71} C${Math.min(536-t*.38,659-t)} ${379-a*.71} ${681-t} ${282-a*.22} ${681-t} 211 C${681-t} ${112+a*.41} ${Math.min(478,653-t)} ${12+a} 363 ${12+a} C${222+t*.39} ${12+a} ${112+t*.42} ${71+a*.46} ${28+t*.78} ${137+a*.53} Z`);
        const bajo = dibujo(`M278 401 L479 401 C622 401 683 470 683 567 C683 708 561 772 366 772 C221 772 106 728 28 646 L${28+t*.81} ${646-a*.55} C${127+t*.37} ${716-a*.48} ${231+t*.35} ${772-a} 366 ${772-a} C${519-t*.28} ${772-a} ${683-t} ${664-a*.41} ${683-t} 567 C${683-t} ${508+a*.16} ${507-t*.27} ${401+a*.71} 383 ${401+a*.71} L278 ${401+a*.71} Z`);
        return [w,[alto,bajo]];
      }
      case '4': return [746,[pol([356,24],[356+t*.90,24],[28+t*.89,473],[28,473]),
        hor(28,495,530,h*.79),v(720-t,24)]];
      case '5': {
        const w=709, a=h*.94;
        const cuenco = dibujo(`M33 24 L680 24 L680 ${24+h} L${33+t} ${24+h} L${33+t} 308 C${mezcla(33+t,327,.32)} 275 ${mezcla(33+t,327,.72)} 263 327 263 C539 263 684 351 684 527 C684 688 544 772 338 772 C183 772 79 717 24 625 L${24+t*.85} 567 C${108+t*.54} ${643-a*.20} 244 ${772-a} 338 ${772-a} C${522-t*.28} ${772-a} ${684-t} ${637-a*.41} ${684-t} 527 C${684-t} ${388+a*.31} ${515-t*.30} ${263+a} 327 ${263+a} C${222+t*.29} ${263+a} ${112+t*.35} ${296+a*.78} 86 ${407+a*.48} L33 387 Z`);
        return [w,[cuenco]];
      }
      case '6': {
        const arriba = dibujo(`M27 502 L27 382 C27 130 147 12 364 12 C535 12 634 70 683 176 L${683-t*.73} ${176+t*.25} C${620-t*.38} ${81+h*.55} 457 ${12+h} 365 ${12+h} C${157+t*.38} ${12+h} ${27+t} ${173+h*.48} ${27+t} 365 L${27+t} 401 L${27+t*.58} 469 L27 502 Z`);
        return [710,[arriba,disco(357,565,329,207,Math.max(.13,hueco))]];
      }
      case '7': return [707,[hor(26,24,655),pol([522-t*.25,24+h+corte],[681,24+h+corte],
        [318+t*.16,760],[318-t*.93,760])]];
      case '8': return [724,[disco(362,195,309,182,Math.max(.14,hueco)),
        disco(362,586,336,198,Math.max(.14,hueco))]];
      case '9': return giraCaja(modulo('6',peso,redondez),784);
      case 'a': {
        const w=589, s0=s*.91, y=412, x=w-24-s0;
        // La junta horizontal corta panza y hombro sin dejar un asta suelta.
        const arco = dibujo(`M30 333 C48 232 147 177 306 177 C472 177 565 248 565 373 L565 ${y} L${x} ${y} L${x} 372 C${x} ${294+s0*.24} 416 ${177+s0*.69} 306 ${177+s0*.69} C207 ${177+s0*.69} ${67+s0*.50} ${272+s0*.25} ${30+s0*.76} 358 Z`);
        const cuerpo = dibujo(`M565 ${y+corte} L565 760 L${x} 760 L${x} 736 C${x-41} 755 342 773 251 773 C96 773 24 714 24 598 C24 484 131 ${y+corte} 292 ${y+corte} Z`);
        const ojo = ovalo(282,599,Math.min(120,(x-24)*.35),mezcla(103,60,peso),k,true);
        return [w,[arco,[...cuerpo,...ojo]]];
      }
      case 'b': case 'p': return minúsculaConPanza(letra);
      case 'd': case 'q': return espejo(minúsculaConPanza(letra === 'd' ? 'b' : 'p'));
      case 'c': return [595,[C(306,475,282,295,s,s*.87)]];
      case 'e': {
        const w=611, x=312, y=430;
        const cabeza=dibujo(`M24 ${y} C24 276 111 181 312 181 C513 181 585 276 585 ${y} Z M${x+s*.70} ${y-s*.40} C${x+s*.70} ${386-s*.20} 380 ${336-s*.15} ${x} ${336-s*.15} C244 ${336-s*.15} ${x-s*.70} ${386-s*.20} ${x-s*.70} ${y-s*.40} Z`);
        const pecho=dibujo(`M24 ${y+corte} L${24+s} ${y+corte} L${24+s} 501 C${24+s} ${651-s*.22} 206 ${772-s*.87} 315 ${772-s*.87} C425 ${772-s*.87} ${541-s*.48} ${660-s*.14} ${574-s*.33} 589 L585 648 C544 730 450 772 315 772 C121 772 24 660 24 491 Z`);
        return [w,[cabeza,pecho]];
      }
      case 'f': {
        const w=456, f=83, a=s*.82;
        const x=f+s*.73, y=19+s*.68;
        const cap = dibujo(`M83 208 C83 87 143 19 296 19 C352 19 399 35 433 62 L${433-s*.40} ${62+s*.48} C${383-s*.36} ${34+s*.62} 327 ${y} 296 ${y} C${x+(296-x)*.59} ${y} ${x} ${126+s*.22} ${x} 208 Z`);
        return [w,[v(f,230,760,s),cap,hor(f+s+corte,326,w-24-f-s-corte,a)]];
      }
      case 'g': {
        const w = 596, arriba = 183, abajo = 689;
        const izquierda = 24, derecha = w - izquierda, unión = derecha-s;
        const panza = refleja(D(w-unión+corte,436,unión-corte-24,253,Math.max(.23,hueco)),w);
        const cola = dibujo(`M${derecha} 711 C${derecha} 855 459 932 287 932 C183 932 91 895 46 845 L${46+s*.66} ${845-s*.48} C${136+s*.30} ${892-s*.45} 209 ${932-s*.78} 287 ${932-s*.78} C${429-s*.24} ${932-s*.78} ${unión} ${825-s*.29} ${unión} 711 Z`);
        return [w,[panza,caja(unión,arriba,s,abajo-arriba),cola]];
      }
      case 'm': {
        const w=853, x=26, arriba=184, piso=488, grosor=s*.84;
        const centro=w/2, r=w-x, a=mezcla(95,174,redondez);
        const t1=mezcla(106,162,peso), cima=arriba+t1;
        const contorno=dibujo(`M${x} ${piso} L${x} 194 L${x+grosor*.85} 194 L${x+grosor*.85} 216 C${x+grosor+45} 191 ${centro-a-47} ${arriba} ${centro-a} ${arriba} C${centro-82} ${arriba} ${centro-33} 209 ${centro} 248 C${centro+40} 207 ${centro+89} ${arriba} ${centro+a} ${arriba} C${r-54} ${arriba} ${r} 281 ${r} 421 L${r} ${piso} L${r-grosor} ${piso} L${r-grosor} 437 C${r-grosor} ${cima+41} ${centro+211} ${cima} ${centro+146} ${cima} C${centro+83} ${cima} ${centro+grosor*.50} ${cima+47} ${centro+grosor*.50} 434 L${centro+grosor*.50} ${piso} L${centro-grosor*.50} ${piso} L${centro-grosor*.50} 437 C${centro-grosor*.50} ${cima+41} ${centro-101} ${cima} ${centro-151} ${cima} C${centro-215} ${cima} ${x+grosor} ${cima+44} ${x+grosor} 435 L${x+grosor} ${piso} Z`);
        return [w,[contorno,v(x,piso+corte,760,grosor),v(centro-grosor/2,piso+corte,760,grosor),v(r-grosor,piso+corte,760,grosor)]];
      }
      case 'h': case 'n': return [602,[v(24,letra === 'h' ? 24 : 194,760,s),hombro(astaCorta+corte,184,578-astaCorta-corte,760)]];
      case 'ı': case 'i': case 'l': return [48+s,[v(24,letra==='l'?24:194,760,s),
        ...(letra==='i'?[hor(24,32,s,108)]:[])]];
      case 'j': return [395,[v(371-s,194,715-corte,s),hor(371-s,32,s,108),cuenco(197,715,174,211,s*.73,s*.84)]];
      case 'k': return [622,[v(24,24,760,s),pol([astaCorta+corte,447],[598-s*.95,184],[598,184],[astaCorta+corte+s*.88,447]),
        pol([astaCorta+corte,469],[astaCorta+corte+s*.89,469],[598,760],[598-s*.97,760],[astaCorta+corte,589])]];
      case 'o': return [631,[disco(315.5,473,291.5,300,Math.max(.19,hueco))]];
      case 'r': {
        const x=astaCorta+corte, r=439-s*.65, y=184+s*.56;
        return [463,[v(24,194,760,s),dibujo(`M${x} 184 C${mezcla(x,439,.70)} 184 439 245 439 365 L${r} 365 C${r} ${y+(365-y)*.36} ${mezcla(x,r,.74)} ${y} ${x} ${y} Z`)]];
      }
      case 's': case 'v': case 'w': case 'x': case 'z': return encoge(modulo(letra.toUpperCase(),peso,redondez),.84,.78);
      case 't': {
        const w=469,x=70,a=s*.83;
        return [w,[pol([x,53],[x+s,53],[x+s,204],[445,204],[445,204+a],
          [x+s,204+a],[x+s,483],[x,483]),
          dibujo(`M${x} 505 L${x+s} 505 C${x+s} ${654-a*.37} 314 ${760-a} 445 ${760-a} L445 760 C200 760 ${x} 689 ${x} 505 Z`)]];
      }
      case 'u': return giraCaja(modulo('n',peso,redondez),944);
      case 'y': return forma(599,[[24,186],[24+s,186],[301,667-s*.30],[575-s,186],
        [575,186],[262+s*.32,925],[262-s*.72,925],[235-s*.28,754]]);
    }
  }

  function titular(letra, peso) {
    const t = mezcla(93, 209, peso), h = Math.round(t * .83);
    const q = (avance, data) => [avance, [dibujo(data)]];
    const g = (avance, vértices) => [avance, [pol(...vértices)]];
    const ce = 760 - h, e = 24+t;
    const bb = (tipo) => {
      const dos = tipo === 'B', pierna = tipo === 'R';
      const w = dos ? 573 : 558, alto = dos ? 376 : 445;
      const fin = 24 + alto;
      const cola = dos ? `C581 ${fin+23} 603 478 603 555 C603 691 531 760 395 760 L24 760`
        : pierna ? `L598 760 L${598-t*1.35} 760 L${320-t*.29} ${fin} L${e} ${fin} L${e} 760 L24 760`
          : `L${e} ${fin} L${e} 760 L24 760`;
      const extra = dos ? `M${e} ${fin+h*.43} L${e} ${ce} L${368-t*.30} ${ce} C${563-t} ${ce} ${603-t} ${618-h*.20} ${603-t} 554 C${603-t} ${493+h*.20} ${511-t*.53} ${fin+h*.43} ${368-t*.30} ${fin+h*.43} Z` : '';
      const a = fin - h * (dos ? .56 : 1);
      return q((dos ? 603 : pierna ? 598 : w) + 25, `M24 24 L${dos ? 380 : 369} 24 C${w-56} 24 ${w} 80 ${w} ${24+alto*.49} C${w} ${24+alto*.81} ${w-43} ${fin-23} ${dos ? 477 : 402} ${fin} ${cola} Z M${e} ${24+h} L${e} ${a} L${345-t*.21} ${a} C${w-t-23} ${a} ${w-t} ${24+alto*.72-h*.32} ${w-t} ${24+alto*.49} C${w-t} ${24+alto*.31+h*.30} ${w-t-24} ${24+h} ${345-t*.21} ${24+h} Z ${extra}`);
    };
    const abierta = (esG = false) => q(620, `M594 266 L${594-t} 266 C${594-t} ${103+h*.6} 385 ${13+h} 306 ${13+h} C${105+t} ${13+h} ${22+t} ${132+h*.58} ${22+t} 392 C${22+t} ${642-h*.58} ${117+t} ${771-h} 306 ${771-h} C${424-t*.33} ${771-h} ${596-t} ${665-h*.2} ${596-t} ${esG ? 478 : 530} ${esG ? `L339 478 L339 ${478-h*.80} L596 ${478-h*.80}` : 'L594 530'} C599 678 518 771 309 771 C83 771 22 634 22 392 C22 148 93 13 310 13 C498 13 594 106 594 266 Z`);
    const lazo = (x, y, rx, ry, grueso = 1, k = .75) => [
      ...ovalo(x,y,rx,ry,k), ...ovalo(x,y,rx-t*grueso,ry-h*grueso,k-.08,true)];
    const gancho = (w, y, p, piso) => q(w, `M24 ${y} L${e} ${y} L${e} ${p+72} C${e+35} ${p+19} ${w-250} ${p} ${w-180} ${p} C${w-78} ${p} ${w-24} ${p+65} ${w-24} ${p+204} L${w-24} ${piso} L${w-24-t*.91} ${piso} L${w-24-t*.91} ${p+214} C${w-24-t*.91} ${p+135+h*.24} ${w-123-t*.18} ${p+h} ${w-245} ${p+h} C${e+39} ${p+h} ${e} ${p+163+h*.24} ${e} ${p+242} L${e} ${piso} L24 ${piso} Z`);
    switch (letra) {
      case 'A': return q(644, `M26 760 L${244-t*.17} 24 L${400+t*.17} 24 L618 760 L${618-t} 760 L${556-t*.76} 607 L${88+t*.76} 607 L${26+t} 760 Z M${103+t*.63} ${607-h} L${541-t*.63} ${607-h} L${328+t*.04} ${137+h*.59} L${316-t*.04} ${137+h*.59} Z`);
      case 'B': case 'P': case 'R': return bb(letra);
      case 'C': return abierta();
      case 'D': {
        const x = Math.max(e+17,290-t*.34), r=587-t, largo=Math.min(476-t*.32,r-46);
        return q(611, `M24 24 L293 24 C505 24 587 148 587 391 C587 634 503 760 293 760 L24 760 Z M${e} ${24+h} L${e} ${ce} L${x} ${ce} C${largo} ${ce} ${r} ${608-h*.51} ${r} 391 C${r} ${174+h*.51} ${largo} ${24+h} ${x} ${24+h} Z`);
      }
      case 'E': case 'F': return g(letra === 'E' ? 555 : 531, [[24,24], [letra==='E'?531:512,24], [letra==='E'?531:512,24+h], [e,24+h], [e,380-h/2], [487,380-h/2], [487,380+h/2], [e,380+h/2], ...(letra === 'E' ? [[e,ce], [531,ce], [531,760]] : [[e,760]]), [24,760]]);
      case 'G': return abierta(true);
      case 'H': return g(608, [[24,24], [e,24], [e,387-h/2], [584-t,387-h/2], [584-t,24], [584,24], [584,760], [584-t,760], [584-t,387+h/2], [e,387+h/2], [e,760], [24,760]]);
      case 'I': return [48+t, [caja(24,24,t,736)]];
      case 'J': return q(488, `M${464-t} 24 L464 24 L464 495 C464 674 387 771 226 771 C92 771 29 699 12 583 L${12+t*.81} ${583-h*.09} C${49+t*.65} ${647-h*.34} 175 ${771-h} 225 ${771-h} C${374-t*.30} ${771-h} ${464-t} ${620-h*.34} ${464-t} 495 Z`);
      case 'K': return g(632, [[24,24], [e,24], [e,342], [475-t*.40,24], [608,24], [385+t*.13,360], [608,760], [608-t*1.28,760], [275+t*.02,486], [e,430+t*.31], [e,760], [24,760]]);
      case 'L': return g(528, [[24,24], [e,24], [e,ce], [504,ce], [504,760], [24,760]]);
      case 'M': return g(788, [[24,24], [204+t*.14,24], [394,464-t*.35], [584-t*.14,24], [764,24], [764,760], [764-t,760], [764-t,24+h*1.28], [443,698], [345,698], [e,24+h*1.28], [e,760], [24,760]]);
      case 'N': return g(637, [[24,24], [100+t*.46,24], [613-t,574-h*.51], [613-t,24], [613,24], [613,760], [537-t*.46,760], [e,210+h*.51], [e,760], [24,760]]);
      case 'O': return [614, [lazo(307,392,286,379)]];
      case 'Q': {
        const exterior = dibujo('M307 13 C523 13 593 129 593 392 C593 495 582 567 559 624 L622 746 L536 804 L441 738 C431 759 377 771 307 771 C90 771 21 658 21 392 C21 127 90 13 307 13 Z');
        return [646, [[...exterior, ...ovalo(307,392,286-t,379-h,.68,true)]]];
      }
      case 'S': {
        // Dos curvas de cintura con tangentes largas. Los remates mantienen su ángulo al variar el peso.
        const a = h*.98, b = t*.99;
        return q(588, `M558 201 L${558-b*.77} ${201+a*.20} C${491-b*.32} ${115+a*.44} 386 ${12+a} 291 ${12+a} C${163+b*.41} ${12+a} ${26+b} ${126+a*.25} ${26+b} 222 C${26+b} ${287+a*.07} 228 ${325-a*.37} 318 ${344-a*.45} C448 ${371-a*.58} 564 ${426-a*.19} 564 552 C564 702 458 772 286 772 C151 772 52 713 20 600 L${20+b*.85} ${600-a*.22} C${83+b*.42} ${683-a*.38} 199 ${772-a} 290 ${772-a} C${420-b*.38} ${772-a} ${564-b} ${653-a*.35} ${564-b} 552 C${564-b} ${480-a*.09} 357 ${465+a*.37} 255 ${442+a*.34} C105 ${408+a*.29} 26 352 26 226 C26 91 130 12 290 12 C423 12 515 74 558 201 Z`);
      }
      case 'T': return g(592, [[21,24], [571,24], [571,24+h], [296+t/2,24+h], [296+t/2,760], [296-t/2,760], [296-t/2,24+h], [21,24+h]]);
      case 'U': return q(619, `M24 24 L${e} 24 L${e} 490 C${e} ${680-h*.48} ${191+t*.54} ${771-h} 309 ${771-h} C${428-t*.54} ${771-h} ${595-t} ${680-h*.48} ${595-t} 490 L${595-t} 24 L595 24 L595 492 C595 687 510 771 309 771 C109 771 24 687 24 492 Z`);
      case 'V': return g(622, [[19,24], [19+t,24], [311,771-h*1.5], [603-t,24], [603,24], [375+t*.03,760], [247-t*.03,760]]);
      case 'W': return g(846, [[19,24], [19+t*.89,24], [227,724-h*.91], [361-t*.06,24], [485+t*.06,24], [619,724-h*.91], [827-t*.89,24], [827,24], [704,760], [549,760], [423,224+h*.56], [297,760], [142,760]]);
      case 'X': return g(624, [[23,24], [23+t*1.10,24], [312,363-h*.67], [601-t*1.10,24], [601,24], [367+t*.06,381], [602,760], [602-t*1.15,760], [312,414+h*.75], [22+t*1.15,760], [22,760], [257-t*.06,381]]);
      case 'Y': return g(617, [[16,24], [16+t,24], [309,366-h*.52], [601-t,24], [601,24], [309+t*.51,497], [309+t*.51,760], [309-t*.51,760], [309-t*.51,497]]);
      case 'Z': return g(574, [[26,24], [550,24], [550,24+h*.81], [99+t*.75,ce], [550,ce], [550,760], [24,760], [24,760-h*.81], [473-t*.75,24+h], [26,24+h]]);
      case '0': return [580, [lazo(290,392,267,379,1,.85)]];
      case '1': return g(427, [[24,119], [249-t*.24,24], [402,24], [402,760], [402-t,760], [402-t,24+h*.74], [24,119+h]]);
      case '2': {
        const x = 604-t*.91, y = 253+h*.04;
        const cx = 327-t*.07, cy = 434-h*.38, pie = 130+t*.33;
        return q(627, `M26 278 C34 104 146 13 330 13 C512 13 604 110 604 250 C604 396 502 459 347 518 C${244+t*.14} 557 ${pie-19} ${ce-39} ${pie-19} ${ce-13} C${pie-19} ${ce-4} ${pie-10} ${ce} ${pie+7} ${ce} L603 ${ce} L603 760 L24 760 L24 ${760-h*.70} C24 ${588-h*.43} ${cx-66} ${cy+28} ${cx} ${cy} C${cx+47} ${cy-20} ${x} ${y+83-h*.19} ${x} ${y} C${x} ${127+h*.57} ${455-t*.30} ${13+h} 330 ${13+h} C${182+t*.33} ${13+h} ${26+t} ${152+h*.38} ${26+t} 278 Z`);
      }
      case '3': return q(585, `M26 200 C67 66 154 12 306 12 C470 12 551 94 551 224 C551 305 515 350 462 379 C531 405 562 467 562 558 C562 702 465 773 290 773 C151 773 54 722 19 603 L${19+t} 565 C${59+t} ${655-h*.21} 202 ${773-h} 285 ${773-h} C${453-t*.3} ${773-h} ${562-t} ${658-h*.27} ${562-t} 554 C${562-t} ${471+h*.12} ${438-t*.25} ${402+h*.53} 310 ${402+h*.53} L225 ${402+h*.53} L225 ${402-h*.53} L303 ${402-h*.53} C${442-t*.26} ${402-h*.53} ${551-t} ${318-h*.33} ${551-t} 223 C${551-t} ${114+h*.43} 401 ${12+h} 305 ${12+h} C197 ${12+h} ${74+t} ${148+h*.23} ${26+t} 236 Z`);
      case '4': return q(611, `M${358-t*.19} 24 L${533+t*.17} 24 L${533+t*.17} 507 L590 507 L590 ${507+h} L${533+t*.17} ${507+h} L${533+t*.17} 760 L${533-t*.83} 760 L${533-t*.83} ${507+h} L22 ${507+h} L22 516 Z M${533-t*.83} 507 L${533-t*.83} ${120+h*.22} L${331-t*.76} 507 Z`);
      case '5': {
        const x = 67+t*.78, a = h*.96, foco = 290-a*.14;
        return q(583, `M69 24 L534 24 L534 ${24+h} L${x} ${24+h} L${x} ${foco+21} C${x+51} ${foco+3} 277 ${foco} 325 ${foco} C477 ${foco} 558 390 558 529 C558 689 456 773 291 773 C154 773 53 721 20 620 L${20+t*.92} ${620-a*.26} C${70+t*.44} ${688-a*.32} 201 ${773-a} 290 ${773-a} C${421-t*.35} ${773-a} ${558-t} ${663-a*.32} ${558-t} 530 C${558-t} ${424+a*.38} ${431-t*.33} ${foco+a} 311 ${foco+a} C${225+t*.08} ${foco+a} ${108+t*.34} ${foco+a+23} ${70+t*.27} ${foco+a+68} L42 ${foco+a+31} Z`);
      }
      case '6': {
        const x=25+t, arriba=12+h, salida=mezcla(368,332,peso);
        const afuera=dibujo(`M564 204 L${564-t*.86} ${204+h*.15} C${493-t*.25} ${100+h*.49} 420 ${arriba} 318 ${arriba} C${152+t*.34} ${arriba} ${x} ${194+h*.32} ${x} ${salida} C${x} ${salida+22} ${x+12} ${salida+23} ${x+27} ${salida+9} C${x+53} ${salida-14} ${mezcla(232,297,peso)} 287 321 287 C480 287 566 374 566 525 C566 680 474 773 297 773 C99 773 25 652 25 420 C25 151 118 12 318 12 C459 12 546 83 564 204 Z`);
        const ojo=ovalo(296,530,260-t*.95,238-h*.91,.66,true);
        return [592,[[...afuera,...ojo]]];
      }
      case '7': return g(608, [[22,24], [584,24], [584,24+h*.89], [277+t*.11,760], [277-t*.99,760], [466-t*.54,24+h], [22,24+h]]);
      case '8': return q(577, `M287 12 C457 12 540 87 540 224 C540 300 507 348 449 381 C518 410 554 469 554 556 C554 694 465 773 287 773 C110 773 23 696 23 556 C23 469 59 409 128 380 C70 347 38 298 38 224 C38 88 119 12 287 12 Z M287 ${12+h*.84} C${128+t*.61} ${12+h*.84} ${38+t*.88} ${141+h*.28} ${38+t*.88} 224 C${38+t*.88} ${313-h*.39} ${147+t*.47} ${380-h*.46} 287 ${380-h*.46} C${426-t*.47} ${380-h*.46} ${540-t*.88} ${314-h*.39} ${540-t*.88} 224 C${540-t*.88} ${141+h*.28} ${446-t*.61} ${12+h*.84} 287 ${12+h*.84} Z M287 ${380+h*.49} C${128+t*.60} ${380+h*.49} ${23+t*.93} ${459+h*.40} ${23+t*.93} 554 C${23+t*.93} ${652-h*.35} ${115+t*.52} ${773-h*.90} 287 ${773-h*.90} C${459-t*.52} ${773-h*.90} ${554-t*.93} ${652-h*.35} ${554-t*.93} 554 C${554-t*.93} ${459+h*.40} ${446-t*.60} ${380+h*.49} 287 ${380+h*.49} Z`);
      case '9': {
        const [w, piezas] = titular('6', peso);
        return [w, piezas.map(p => gira(p, 590, 785))];
      }
      case 'a': return q(523, `M33 317 C57 225 129 181 264 181 C424 181 499 252 499 406 L499 760 L${499-t*.87} 760 L${499-t*.89} 713 C${462-t*.89} 746 ${Math.min(344,456-t*.89)} 770 225 770 C85 770 23 717 23 610 C23 508 95 ${423-h*.16} 247 ${423-h*.16} L${499-t*.89} ${423-h*.16} L${499-t*.89} ${409-h*.19} C${499-t*.89} ${321+h*.15} 361 ${181+h} 264 ${181+h} C183 ${181+h} ${66+t*.81} ${278+h*.35} ${33+t*.92} 339 Z M${499-t*.89} ${423+h*.64} L247 ${423+h*.64} C${112+t*.58} ${423+h*.64} ${23+t*.88} 544 ${23+t*.88} 605 C${23+t*.88} 663 ${106+t*.48} ${770-h*.81} 231 ${770-h*.81} C351 ${770-h*.81} ${499-t*.89} ${674-h*.45} ${499-t*.89} 595 Z`);
      case 'b': case 'p': case 'd': case 'q': {
        const baja = letra === 'p' || letra === 'q';
        const w = 554, s = t*.89, piso = baja ? 929 : 760, tope = baja ? 195 : 24;
        const [, [v]] = q(w, `M24 ${tope} L${24+s} ${tope} L${24+s} 234 C${96+s} 199 220 181 315 181 C467 181 530 278 530 476 C530 675 467 773 315 773 C220 773 ${96+s} 747 ${24+s} 713 L${24+s} ${piso} L24 ${piso} Z M282 ${181+h*.87} C${135+s} ${181+h*.87} ${24+s} ${296+h*.42} ${24+s} 476 C${24+s} ${652-h*.42} ${138+s} ${773-h*.88} 282 ${773-h*.88} C${429-s*.45} ${773-h*.88} ${530-s} ${658-h*.43} ${530-s} 476 C${530-s} ${294+h*.43} ${429-s*.45} ${181+h*.87} 282 ${181+h*.87} Z`);
        return [w, [letra === 'd' || letra === 'q' ? refleja(v, w) : v]];
      }
      case 'c': {
        const [w, [v]] = abierta();
        return [w*.83, [mueve(v, x => x*.83, (_,y) => 760+(y-760)*.772)]];
      }
      case 'e': return q(531, `M505 499 L${22+t*.89} 499 C${22+t*.89} ${661-h*.34} ${113+t*.57} ${773-h*.89} 270 ${773-h*.89} C${mezcla(270,502-t*.80,.48)} ${773-h*.89} ${492-t*.80} ${630-h*.25} ${502-t*.80} 591 L504 630 C476 726 397 773 269 773 C95 773 22 677 22 476 C22 276 102 181 271 181 C435 181 505 284 505 463 Z M${505-t*.87} ${499-h*.67} C${505-t*.87} ${334+h*.29} ${Math.max(282,419-t*.54)} ${181+h*.87} 268 ${181+h*.87} C${Math.min(256,133+t*.64)} ${181+h*.87} ${22+t*.89} ${Math.min(335+h*.34,484-h*.67)} ${22+t*.89} ${499-h*.67} Z`);
      case 'f': return q(414, `M76 760 L76 ${318+h*.78} L17 ${318+h*.78} L17 318 L76 318 L76 251 C76 76 168 18 301 18 L397 18 L397 ${18+h*.83} L301 ${18+h*.83} C${215+t*.24} ${18+h*.83} ${76+t*.88} ${116+h*.38} ${76+t*.88} 251 L${76+t*.88} 318 L380 318 L380 ${318+h*.78} L${76+t*.88} ${318+h*.78} L${76+t*.88} 760 Z`);
      case 'g': return q(554, `M530 195 L530 713 C530 878 443 942 283 942 C171 942 90 912 43 843 L${43+t*.74} ${816-h*.11} C${108+t*.67} ${874-h*.25} 194 ${942-h*.89} 282 ${942-h*.89} C${440-t*.44} ${942-h*.89} ${530-t*.90} ${866-h*.61} ${530-t*.90} 712 L${530-t*.90} 681 C${484-t*.90} 723 ${Math.min(404,491-t*.90)} 741 267 741 C105 741 22 653 22 458 C22 271 102 181 263 181 C${Math.min(382,478-t*.90)} 181 ${504-t*.90} 204 ${530-t*.90} 245 L${530-t*.90} 195 Z M285 ${181+h*.86} C${113+t*.46} ${181+h*.86} ${22+t*.89} ${301+h*.4} ${22+t*.89} 458 C${22+t*.89} ${623-h*.33} ${119+t*.52} ${741-h*.87} 285 ${741-h*.87} C${423-t*.34} ${741-h*.87} ${530-t*.90} ${622-h*.4} ${530-t*.90} 458 C${530-t*.90} ${300+h*.4} ${423-t*.35} ${181+h*.86} 285 ${181+h*.86} Z`);
      case 'h': return gancho(532, 24, 182, 760);
      case 'ı': case 'i': case 'l': {
        const s = t*.91;
        return [48+s, [caja(24, letra === 'l' ? 24 : 195, s, letra === 'l' ? 736 : 565),
          ...(letra === 'i' ? [caja(24, 28, s, h*.77)] : [])]];
      }
      case 'j': return q(122+t*.85, `M${122+t*.85-24} 195 L${122+t*.85-24} 698 C${122+t*.85-24} 877 75 927 14 931 L14 ${931-h*.78} C58 ${911-h*.53} 98 ${837-h*.35} 98 698 L98 195 Z M98 28 L${98+t*.85} 28 L${98+t*.85} ${28+h*.77} L98 ${28+h*.77} Z`);
      case 'k': return g(530, [[24,24], [e,24], [e,416], [495-t*.93,195], [506,195], [341+t*.12,448], [506,760], [506-t*1.12,760], [264+t*.05,532], [e,551], [e,760], [24,760]]);
      case 'm': {
        const s = t*.85, w = 798;
        return q(w, `M24 195 L${24+s} 195 L${24+s} 239 C${65+s} 201 221 182 270 182 C329 182 381 205 412 242 C463 202 523 182 618 182 C731 182 774 258 774 380 L774 760 L${774-s} 760 L${774-s} 405 C${774-s} ${323+h*.24} 654 ${182+h*.88} 598 ${182+h*.88} C516 ${182+h*.88} ${400+s*.56} ${330+h*.24} ${400+s*.56} 430 L${400+s*.56} 760 L${400-s*.44} 760 L${400-s*.44} 402 C${400-s*.44} ${322+h*.24} 316 ${182+h*.88} 263 ${182+h*.88} C181 ${182+h*.88} ${24+s} ${329+h*.24} ${24+s} 427 L${24+s} 760 L24 760 Z`);
      }
      case 'n': return gancho(532, 195, 182, 760);
      case 'o': return [529, [lazo(264.5,477,246,292,.89)]];
      case 'r': return q(392, `M24 195 L${e} 195 L${e} 253 C${85+t*.74} 209 238 184 368 184 L368 ${184+h*.96} C250 ${184+h*.96} ${e} ${318+h*.26} ${e} 463 L${e} 760 L24 760 Z`);
      case 't': return q(408, `M77 55 L${77+t*.89} 55 L${77+t*.89} 195 L384 195 L384 ${195+h*.77} L${77+t*.89} ${195+h*.77} L${77+t*.89} 524 C${77+t*.89} ${662-h*.24} 240 ${760-h*.80} 327 ${760-h*.80} L384 ${760-h*.80} L384 760 L315 760 C161 760 77 704 77 549 L77 ${195+h*.77} L16 ${195+h*.77} L16 195 L77 195 Z`);
      case 'u': {
        const [w, v] = gancho(532, 188, 184, 760);
        return [w, v.map(p => gira(p, w, 956))];
      }
      case 'v': return g(549,[[18,195],[18+t*1.05,195],[274,752-h*.95],[531-t*1.05,195],[531,195],
        [342+t*.06,760],[207-t*.06,760]]);
      case 'w': {
        const [w,piezas] = titular('W',mezcla(peso,1,.23));
        return [w*.91,piezas.map(p => mueve(p,x => x*.91,(_,y) => 760+(y-760)*.768))];
      }
      case 'x': return g(544,[[21,195],[21+t*1.04,195],[272,455-h*.51],[523-t*1.04,195],[523,195],
        [272+t*.42,467],[523,760],[523-t*1.08,760],[272,483+h*.57],[21+t*1.08,760],[21,760],[272-t*.42,467]]);
      case 'y': return g(553,[[16,195],[16+t*1.01,195],[284,660-h*.47],[537-t*.95,195],[537,195],
        [247+t*.41,927],[247-t*.61,927],[222-h*.45,751]]);
      case 'z': {
        const a=h*.90;
        return g(504,[[24,195],[480,195],[480,195+a*.76],[89+t*.59,760-a],
          [480,760-a],[480,760],[24,760],[24,760-a*.76],[413-t*.59,195+a],[24,195+a]]);
      }
      case 's': {
        const [w,v] = titular('S',mezcla(peso,1,.19));
        return [w*.88,v.map(p => mueve(p,x => x*.88,(_,y) => 760+(y-760)*.769))];
      }
    }
  }

  const eje = (id, nombre, def) => ({id, nombre, min: 0, max: 1, def});
  const ejeCursiva = eje('cursiva', 'Cursiva', 0);
  const datos = {
    GORDA: {nombre: 'Gorda', caja: 'unicase', ejes: [eje('ancho', 'Ancho', .55), eje('peso', 'Peso', .72), ejeCursiva]},
    MODULO: {nombre: 'Módulo', caja: 'mixta', ejes: [eje('peso', 'Peso', .67), eje('redondez', 'Redondez', .86), ejeCursiva]},
    TITULAR: {nombre: 'Titular', caja: 'mixta', ejes: [eje('peso', 'Peso', .67), eje('ancho', 'Ancho', .37), ejeCursiva]}
  };
  const externas = Object.fromEntries([
    ['MODA', 'MODA', 'bodoni-moda', eje('peso', 'Peso', .50)],
    ['FILO', 'FILO', 'cormorant-garamond', eje('peso', 'Peso', .50)],
    ['OLEAJE', 'OLEAJE', 'fraunces', eje('peso', 'Peso', .65)],
    ['CRONICA', 'CRÓNICA', 'newsreader', eje('peso', 'Peso', .45)],
    ['CLARA', 'CLARA', 'hanken-grotesk', eje('peso', 'Peso', .55)],
    ['VERTICAL', 'VERTICAL', 'saira', eje('peso', 'Peso', .58)],
    ['ANCHA', 'ANCHA', 'anybody', eje('peso', 'Peso', .59)],
    ['MAQUINA', 'MÁQUINA', 'maquina'],
    ['MARCADOR', 'MARCADOR', 'shantell-sans', eje('peso', 'Peso', .47)],
    ['SENAL', 'SEÑAL', 'sixtyfour', eje('barrido', 'Barrido', .46)],
    ['AEROSOL', 'AEROSOL', 'rubik-spray-paint'],
    ['GARGOLA', 'GÁRGOLA', 'grenze-gotisch', eje('peso', 'Peso', .50)],
    ['LAVA', 'LAVA', 'pilowlava', null, 'unicase'],
    ['TRUCO', 'TRUCO', 'trickster']
  ].map(([id, nombre, archivo, variable, caja='mixta']) => [id, {nombre, archivo, variable, caja,
    ejes:variable ? [variable, ejeCursiva] : [ejeCursiva]}]));
  const rutaTipos = typeof document === 'undefined' ? '' : document.currentScript?.src;
  const familias = () => Object.entries({...datos,...externas}).map(([id, f]) => ({
    id, nombre:f.nombre, caja:f.caja, ejes:f.ejes.map(e => ({...e})), lista:!f.archivo || !!f.fuente,
    carga:() => f.archivo ? cargaFuente(f) : Promise.resolve()
  }));

  function cargaFuente(familia) {
    if (familia.carga) return familia.carga;
    const ruta = `tipos/${familia.archivo}.json`;
    familia.carga = Promise.resolve().then(() => fetch(rutaTipos ? new URL(ruta, rutaTipos) : ruta)).then(respuesta => {
      if (!respuesta.ok) throw new Error(`No llegó ${familia.nombre} (${respuesta.status})`);
      return respuesta.json();
    }).then(fuente => {
      if (fuente.v !== 1 || fuente.e !== !!familia.variable || !fuente.r) throw new Error('Datos de letra incompatibles');
      for (const postura of [fuente.r, fuente.i].filter(Boolean)) {
        postura.indice = new Map(Array.from(postura.c, (letra, i) => [letra, i]));
        postura.glifos = new Map();
      }
      familia.fuente = fuente;
    }).catch(error => {
      familia.carga = null;
      throw error;
    });
    return familia.carga;
  }
  function estilo(id, ejes, familia) {
    if (!familia) throw new RangeError('Familia de FLIP desconocida');
    const s = {id, escalaX: 1};
    for (const {id, min, max, def} of familia.ejes) {
      const valor = ejes?.[id];
      s[id] = Number.isFinite(valor) ? limita(valor, min, max) : def;
    }
    if (id === 'GORDA') s.escalaX = mezcla(.76, 1.20, s.ancho);
    if (id === 'TITULAR') s.escalaX = mezcla(.72, 1.24, s.ancho);
    return s;
  }
  function glifo(letra, s) {
    if (s.id === 'GORDA') return gorda(letra, s.peso);
    if (s.id === 'MODULO') return modulo(letra, s.peso, s.redondez);
    return titular(letra, s.peso);
  }
  function agregaContorno(path, contorno) {
    for (const v of contorno) {
      switch (v[0]) {
        case 'M': path.moveTo(v[1],v[2]); break;
        case 'L': path.lineTo(v[1],v[2]); break;
        case 'C': path.bezierCurveTo(v[1],v[2],v[3],v[4],v[5],v[6]); break;
        case 'Z': path.closePath(); break;
      }
    }
    return path;
  }

  function oblicua(contornos, avance, grados) {
    const ángulo = grados * Math.PI/180, cizalla = Math.tan(ángulo), ancho = 1/Math.cos(ángulo);
    // La corrección de ancho conserva el grosor perpendicular del asta. El avance sigue fijo.
    return contornos.map(tramos => mueve(tramos, (x,y) => avance/2+(x-avance/2)*ancho+(BASE-320-y)*cizalla, (_,y) => y));
  }

  // El diccionario guarda contornos relativos y diferencias entre dos másteres.
  // Un glifo referencia cada contorno con su punto de partida en ambos másteres.
  function lector(cadena) {
    const bytes = atob(cadena);
    let i = 0;
    const byte = () => bytes.charCodeAt(i++);
    function número() {
      let v = 0, bits = 0, b;
      do {b = byte(); v |= (b & 127) << bits; bits += 7;} while (b & 128);
      return (v >>> 1) ^ -(v & 1);
    }
    return {byte, número, queda:() => i < bytes.length};
  }
  function leeContorno(cadena, variable, t, ox, oy, líneas) {
    const {byte, número, queda} = lector(cadena), tramos = [m(ox, BASE-oy)];
    let x = 0, y = 0;
    function punto() {
      x += número(); y += número();
      return variable ? [ox+x+número()*t, BASE-oy-y-número()*t] : [ox+x, BASE-oy-y];
    }
    while (queda()) {
      const op = líneas ? 2 : byte(), a = punto();
      if (op === 2) tramos.push(l(...a));
      else if (op === 4) tramos.push(c(...a, ...punto(), ...punto()));
      else {
        const b = punto(), último = tramos.at(-1), px = último.at(-2), py = último.at(-1);
        tramos.push(c(mezcla(px,a[0],2/3),mezcla(py,a[1],2/3),mezcla(b[0],a[0],2/3),mezcla(b[1],a[1],2/3),...b));
      }
    }
    tramos.push(z);
    return tramos;
  }
  function preparaExterno(postura, letra, variable, t, inclinada) {
    const índice = postura.indice.get(letra);
    if (índice === undefined) return null;
    const llave = (índice*51 + Math.round(t*50))*2 + Number(inclinada);
    const guardado = postura.glifos.get(llave);
    if (guardado) return guardado;
    const {número, queda} = lector(postura.g[índice]);
    const avance = número() + (variable ? número()*t : 0);
    const tramos = [];
    while (queda()) {
      const forma = postura.p[número()];
      let x = número(), y = número();
      if (variable) {x += número()*t; y += número()*t;}
      tramos.push(...leeContorno(forma,variable,t,x,y,postura.l));
    }
    let contornos = tramos.length ? [tramos] : [];
    if (inclinada) contornos = oblicua(contornos,avance,8);
    const path = new Path2D();
    for (const contorno of contornos) agregaContorno(path,contorno);
    const dato = {avance, contornos, path};
    if (postura.glifos.size >= 512) postura.glifos.delete(postura.glifos.keys().next().value);
    postura.glifos.set(llave,dato);
    return dato;
  }

  function signo(letra, {id, peso, redondez}) {
    const gorda = id === 'GORDA', módulo = id === 'MODULO';
    const t = gorda ? mezcla(222, 303, peso) : módulo ? mezcla(128, 250, peso) : mezcla(93, 200, peso);
    const radio = gorda ? 48 : módulo ? redondez * t / 3 : 7;
    const barra = (x, y, w, h) => redonda(x,y,w,h,radio);
    const punto = (x,y,r = t*.47) => gorda ? ovalo(x,y,r,r,.65) : barra(x-r,y-r,r*2,r*2);
    const margen = 30;
    const centro = margen + t/2;
    const w = 2*centro;
    const cruce = t*(gorda ? .78 : .72), f = 387 - cruce/2;
    const diagonal = (w, t, y0, y1) => pol([w-24-t,y0],[w-24,y0],[24+t,y1],[24,y1]);
    switch (letra) {
      case '.': return [w, [punto(centro,760-t*.47)]];
      case ',': {
        const r = t*.47;
        return [w, [dibujo(`M${centro-r} ${760-r} C${centro-r} ${760-r*1.64} ${centro-r*.54} ${760-r*2} ${centro} ${760-r*2} C${centro+r*.65} ${760-r*2} ${centro+r} ${760-r*1.57} ${centro+r} ${760-r*.82} C${centro+r} ${760+r*.26} ${centro+r*.24} ${760+r*.78} ${centro-r*.70} ${760+r*.79} L${centro-r*.70} 760 C${centro-r*.42} ${760-r*.15} ${centro-r*.40} ${760-r*.39} ${centro-r*.41} ${760-r*.50} C${centro-r*.81} ${760-r*.59} ${centro-r} ${760-r*.67} ${centro-r} ${760-r} Z`)]];
      }
      case ':': return [w, [punto(centro,760-t*.47), punto(centro,390-t*.47)]];
      case ';': return [w, [...signo(',', {id,peso,redondez})[1], punto(centro,390-t*.47)]];
      case '!': return [w, [pol([margen,24],[w-margen,24],[w/2+t*.37,696-t],[w/2-t*.37,696-t]), punto(centro,760-t*.47)]];
      case '¡': return [w, signo('!', {id,peso,redondez})[1].map(p => gira(p,w,784))];
      case '?': {
        if (gorda) return [606, [dibujo('M26 260 C26 109 137 14 320 14 C492 14 580 108 580 248 C580 352 509 402 427 421 C405 427 396 438 396 454 L159 454 C160 384 221 340 297 312 C348 293 374 276 374 249 C374 227 357 213 326 213 C294 213 276 231 275 260 Z'), punto(278,760-t*.47)]];
        const w = 606, a = 278, gb = gorda ? 17 : 15;
        return [w, [dibujo(`M28 251 C28 99 137 13 314 13 C482 13 580 101 580 245 C580 357 525 404 452 447 C398 478 ${a+t*.45} ${514-t*.23} ${a+t*.45} ${734-t-gb} L${a-t*.45} ${734-t-gb} C${a-t*.45} ${514-t*.23} ${a-t*.20} ${428-t*.16} ${404-t*.20} ${385-t*.14} C${478-t*.37} ${346-t*.14} ${580-t} ${311-t*.23} ${580-t} 247 C${580-t} ${158+t*.37} 399 ${13+t*.82} 314 ${13+t*.82} C212 ${13+t*.82} ${28+t} ${133+t*.39} ${28+t} 251 Z`), punto(a,760-t*.47)]];
      }
      case '¿': return [606, signo('?', {id,peso,redondez})[1].map(p => gira(p,606,773))];
      case '-': case '–': {
        const w = letra === '-' ? 415 : 648;
        return [w, [barra(30,f,w-60,cruce)]];
      }
      case '(' : {
        const w = 331+t*.22;
        return [w, [dibujo(`M${w-29} -36 L${w-29} ${-36+t*.66} C${171+t*.26} ${136+t*.38} ${25+t*.86} 233 ${25+t*.86} 392 C${25+t*.86} 549 ${171+t*.26} ${649-t*.28} ${w-29} ${820-t*.66} L${w-29} 820 C119 718 25 571 25 392 C25 209 119 59 ${w-29} -36 Z`)]];
      }
      case ')': {
        const [w,p] = signo('(', {id,peso,redondez});
        return [w,p.map(q => refleja(q,w))];
      }
      case '«': case '»': {
        const w = 583, b = 236, q = t*.65;
        const una = pol([26,384],[b-q*.5,188],[b+q*.5,188],[116+q*.23,387],[b+q*.5,594],[b-q*.5,594],[26,404]);
        const dos = [una,mueve(una,x=>x+262,(_,y)=>y)];
        return [w,letra === '«' ? dos : dos.map(p=>refleja(p,w))];
      }
      case "'": case '"': {
        const a = t*.57, h = 190+t*.20, una = pol([30,24],[30+a,24],[30+a*.86,24+h],[30+a*.13,24+h]);
        return letra === "'" ? [60+a,[una]] : [92+a*2,[una,mueve(una,x=>x+a+32,(_,y)=>y)]];
      }
      case '#': {
        const a = t*.79, h = t*.73, w = 833, l = 25, r = w-l;
        const y0 = 228, y1 = 533;
        const x = y => 239 - 156*(y-24)/736, x2 = y => x(y)+326;
        return [w, [[...pol([x(24),24],[x(24)+a,24],[x(y0)+a,y0],[x2(y0),y0],
          [x2(24),24],[x2(24)+a,24],[x2(y0)+a,y0],[r,y0],[r,y0+h],[x2(y0+h)+a,y0+h],
          [x2(y1)+a,y1],[r,y1],[r,y1+h],[x2(y1+h)+a,y1+h],[x2(760)+a,760],[x2(760),760],
          [x2(y1+h),y1+h],[x(y1+h)+a,y1+h],[x(760)+a,760],[x(760),760],[x(y1+h),y1+h],
          [l,y1+h],[l,y1],[x(y1),y1],[x(y0+h),y0+h],[l,y0+h],[l,y0],[x(y0),y0]),
          ...pol([x(y0+h)+a,y0+h],[x(y1)+a,y1],[x2(y1),y1],[x2(y0+h),y0+h])]]];
      }
      case '@': {
        const w = 908, a = t*.59 + (id === 'TITULAR' ? 43 : 18), rx=424, ry=382;
        const afuera = sector(454,393,rx,ry,rx-a,ry-a,Math.PI*.25,TAU+Math.PI*.04);
        const ojo = Math.max(49, 160-t*(id === 'TITULAR' ? .52 : .44));
        const unOjo = [...ovalo(415,392,157,162,.65), ...ovalo(415,392,ojo,ojo*.96,.60,true)];
        const ala = Math.min(94,a*.73), borde = 552+ala, piso = 634-ala;
        const rabillo = dibujo(`M${878-ala} 402 L878 402 C878 553 786 634 689 634 C606 634 552 582 552 489 L552 234 L${borde} 234 L${borde} 489 C${borde} ${mezcla(489,piso,.60)} ${mezcla(borde,689,.63)} ${piso} 689 ${piso} C779 ${piso} ${878-ala} 492 ${878-ala} 402 Z`);
        return [w, [afuera,unOjo,rabillo]];
      }
      case '&': {
        const w=747;
        const exterior=dibujo(`M724 760 L512 760 L474 718 C424 752 367 772 288 772 C126 772 25 692 25 567 C25 469 86 402 185 356 C143 307 111 250 111 176 C111 72 204 13 332 13 C463 13 545 76 545 180 C545 269 477 325 381 377 L513 522 C546 487 ${590-t*.13} 433 ${599-t*.14} 380 L706 380 C697 477 658 553 602 617 Z`);
        const ojoAlto=ovalo(326,183,132-t*.25,112-t*.20,.59,true);
        const ojoBajo=ovalo(281,576,147-t*.24,115-t*.22,.63,true);
        return [w,[[...exterior,...ojoAlto,...ojoBajo]]];
      }
      case '%': {
        const a = Math.min(113,t*.64), w = 860;
        const aro = (x,y) => [...ovalo(x,y,150,171,.55),...ovalo(x,y,150-a,171-a,.55,true)];
        return [w, [aro(177,184), aro(683,596), diagonal(w-179,t*.73,24,760).map(([op,...v]) => [op,...v.map((n,i)=>i%2?n:n+88)])]];
      }
      case '+': {
        const w = 666,l = 67,x = w/2-cruce/2,y = w/2+54-cruce/2;
        return [w, [pol([x,y-l*3.50],[x+cruce,y-l*3.50],[x+cruce,y],[w-l,y],[w-l,y+cruce],[x+cruce,y+cruce],
          [x+cruce,y+cruce+l*3.50],[x,y+cruce+l*3.50],[x,y+cruce],[l,y+cruce],[l,y],[x,y])]];
      }
      case '/': return [452, [diagonal(452,t*.62,-10,784)]];
      case '*': {
        const a = t*.42, w = 560;
        const p = caja(-a/2,-215,a,195);
        return [w, Array.from({length:6},(_,i)=>{
          const u = i*TAU/6;
          return mueve(p,(x,y)=>280+x*Math.cos(u)-y*Math.sin(u),(x,y)=>245+x*Math.sin(u)+y*Math.cos(u));
        }).concat([punto(280,245,a*.39)])];
      }
    }
  }

  // Ajustes en unidades del dibujo. 1 y 7 presentan huecos distintos en cada lado.
  const pares = {
    AV: -66, AT: -48, LT: -78, TA: -58, TO: -42, VA: -68, YA: -70,
    RA: -25, PA: -55, FA: -50, UR: -14, RG: -15, FO: -31, NT: -21, YE: -22, AW: -49, AY: -60, LA: -19, LV: -60,
    LY: -70, WA: -51, OT: -29, OV: -28, TY: -23, Yo: -61, To: -44,
    Ta: -49, Te: -42, Tu: -29, Va: -52, Vo: -50, Wa: -39,
    '11': -12, '12': -28, '13': -23, '14': -31, '15': -24, '16': -30, '17': -48,
    '18': -28, '19': -31, '10': -28, '21': -25, '31': -27, '41': -23, '51': -21,
    '61': -28, '71': -31, '81': -28, '91': -26, '01': -24, '07': -19, '27': -23,
    '37': -20, '47': -32, '57': -18, '67': -20, '77': -42, '87': -20, '97': -22,
    '70': -43, '72': -35, '73': -35, '74': -56, '75': -36, '76': -54, '78': -36, '79': -35
  };
  // Los pares se miden sobre el dibujo específico de cada familia.
  const escalaPar = {GORDA: .63, MODULO: .74, TITULAR: .85};
  const acentos = {'\u0301': 'agudo', '\u0303': 'tilde', '\u0308': 'dieresis'};
  const separa = /[\u0301\u0303\u0308]/u;
  function descompone(letra, s) {
    const [base, acento] = Array.from(letra.normalize('NFD'));
    if (base === 'i' && acentos[acento] && s.id !== 'GORDA') return ['ı', acento];
    return [s.id === 'GORDA' ? base.toUpperCase() : base, acento];
  }

  const bezier = (a, b, c, d, t) => {
    const ab = mezcla(a, b, t), bc = mezcla(b, c, t), cd = mezcla(c, d, t);
    return mezcla(mezcla(ab, bc, t), mezcla(bc, cd, t), t);
  };
  function extremos(a, b, c, d) {
    const p = -a + 3 * b - 3 * c + d, q = 2 * (a - 2 * b + c), r = b - a;
    const delta = q * q - 4 * p * r;
    const raíces = Math.abs(p) < 1e-9 ? (Math.abs(q) < 1e-9 ? [] : [-r / q])
      : delta < 0 ? [] : [(-q + Math.sqrt(delta)) / (2 * p), (-q - Math.sqrt(delta)) / (2 * p)];
    return raíces.filter(t => t > 0 && t < 1).map(t => bezier(a, b, c, d, t));
  }
  function cajaTinta(piezas) {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const pieza of piezas) {
      let x, y;
      for (const [op, ...v] of pieza) {
        if (op === 'Z') continue;
        const nx = v[v.length - 2], ny = v[v.length - 1];
        const ex = op === 'C' ? extremos(x, v[0], v[2], nx) : [];
        const ey = op === 'C' ? extremos(y, v[1], v[3], ny) : [];
        x0 = Math.min(x0, nx, ...ex); x1 = Math.max(x1, nx, ...ex);
        y0 = Math.min(y0, ny, ...ey); y1 = Math.max(y1, ny, ...ey);
        x = nx; y = ny;
      }
    }
    return piezas.length ? {x0, x1, y0, y1} : null;
  }
  function marca(tipo, x, arriba, s) {
    const y = arriba - 50;
    const w = s.id === 'GORDA' ? 164 : 111;
    if (tipo === 'agudo') return [pol([x - w * .74, y], [x + w * .01, y - 118],
      [x + w * .93, y - 118], [x + w * .08, y])];
    if (tipo === 'dieresis') return [-1, 1].map(signo =>
      redonda(x + signo * w * .87 - w * .47, y - 84, w * .94, 84, s.id === 'GORDA' ? 15 : 8));
    return [dibujo(`M${x-w*1.55} ${y-17} C${x-w*1.50} ${y-91} ${x-w*.96} ${y-106} ${x-w*.44} ${y-106} C${x+w*.14} ${y-106} ${x+w*.44} ${y-50} ${x+w*.79} ${y-50} C${x+w*1.02} ${y-50} ${x+w*1.11} ${y-65} ${x+w*1.16} ${y-89} L${x+w*1.60} ${y-89} C${x+w*1.51} ${y-15} ${x+w*1.13} ${y+9} ${x+w*.57} ${y+9} C${x+w*.10} ${y+9} ${x-w*.27} ${y-44} ${x-w*.67} ${y-44} C${x-w*.93} ${y-44} ${x-w*1.04} ${y-35} ${x-w*1.08} ${y-17} Z`)];
  }
  const bancos = new Map();
  function banco(s) {
    const clave = `${s.id}/${s.peso ?? ''}/${s.redondez ?? ''}/${s.cursiva >= .5}`;
    let mapa = bancos.get(clave);
    if (!mapa) {
      if (bancos.size === 96) bancos.delete(bancos.keys().next().value);
      mapa = new Map();
      bancos.set(clave, mapa);
    }
    return mapa;
  }
  function obtiene(mapa, letra, sistema) {
    const existente = mapa.get(letra);
    if (existente) return existente;
    const [base, acento] = descompone(letra, sistema);
    const [avance, piezas] = glifo(base, sistema) || (base === ' ' ? [300, []] : signo(base, sistema) || [340, []]);
    const acentuada = acentos[acento] && piezas.length > 0;
    let contornos = piezas;
    if (acentuada) {
      const caja = cajaTinta(piezas);
      contornos = [...piezas, ...marca(acentos[acento], (caja.x0 + caja.x1) / 2, caja.y0, sistema)];
    }
    if (sistema.cursiva >= .5) contornos = oblicua(contornos,avance,sistema.id === 'MODULO' ? 9 : 10);
    const path = new Path2D();
    for (const contorno of contornos) agregaContorno(path, contorno);
    const dato = {avance, base: base === 'ı' ? 'i' : base, contornos, path};
    mapa.set(letra, dato);
    return dato;
  }
  function acomodoCasa(texto, familia, ejes, cuerpo, visita) {
    const opciones = Object.hasOwn(datos, familia) ? datos[familia] : undefined;
    if (!opciones) throw new RangeError('Familia de FLIP desconocida');
    const variable = typeof ejes === 'function';
    const entrada = String(texto ?? '').normalize('NFC');
    const letras = variable ? Array.from(entrada).filter(letra => !separa.test(letra)) : entrada;
    const fijo = variable ? null : estilo(familia, ejes, opciones);
    const mapaFijo = fijo && banco(fijo);
    const sy = Math.max(0, Number.isFinite(cuerpo) ? cuerpo : 1000) / 1000;
    const ajuste = escalaPar[familia];
    let x = 0, anterior = '', escalaAnterior = 0, indice = 0;
    for (const letra of letras) {
      if (!variable && separa.test(letra)) continue;
      const mandos = variable ? ejes(indice, letras.length) : ejes;
      const s = fijo || estilo(familia, mandos, opciones);
      const sx = sy * s.escalaX;
      const dato = obtiene(mapaFijo || banco(s), letra, s);
      const par = pares[anterior + dato.base];
      if (par && mandos?.acomodo !== false) x += par * ajuste * (sx + escalaAnterior) / 2;
      visita(dato, letra, x, sx, sy, indice++);
      x += dato.avance * sx;
      anterior = dato.base;
      escalaAnterior = sx;
    }
    return x;
  }
  const leyenda = {'‘':"'",'’':"'",'‚':',','“':'"','”':'"','„':'"','—':'–'};
  const ángulosFlecha = {'→':0,'↑':-Math.PI/2,'←':Math.PI,'↓':Math.PI/2,'↔':0,'↕':-Math.PI/2};
  const alternos = new Map(), blando = {avance:0, contornos:[]};
  function repuesto(letra, celda) {
    const key = `${celda}/${letra}`;
    if (alternos.has(key)) return alternos.get(key);
    const s = estilo('GORDA', {}, datos.GORDA), mapa = banco(s);
    const anterior = obtiene(mapa, leyenda[letra] || letra, s);
    let {avance, contornos} = anterior;
    if (Object.hasOwn(ángulosFlecha,letra)) {
      const a = ángulosFlecha[letra], ca = Math.cos(a), sa = Math.sin(a);
      const doble = letra === '↔' || letra === '↕';
      const silueta = doble
        ? pol([420,0],[155,-248],[155,-92],[-155,-92],[-155,-248],[-420,0],[-155,248],[-155,92],[155,92],[155,248])
        : pol([360,0],[55,-285],[55,-98],[-300,-98],[-300,98],[55,98],[55,285]);
      avance = 920;
      contornos = [mueve(silueta,(x,y)=>460+x*ca-y*sa,(x,y)=>397+x*sa+y*ca)];
    } else if (letra === '…') {
      const punto = obtiene(mapa,'.',s);
      avance = punto.avance*3;
      contornos = [0,1,2].flatMap(i=>punto.contornos.map(t=>mueve(t,x=>x+i*punto.avance,(_,y)=>y)));
    } else if (letra === 'µ') {
      avance = 675;
      contornos = [dibujo('M58 315 L228 315 L228 590 C228 637 244 659 276 659 C313 659 337 630 337 584 L337 315 L514 315 L514 608 C514 639 522 650 547 650 L580 650 L580 760 L482 760 C414 760 389 737 372 697 C344 745 304 765 247 765 L228 765 L228 931 L58 931 Z')];
    } else if (letra === '¤') {
      avance = 760;
      const aros = [...ovalo(380,452,215,215),...ovalo(380,452,98,98,.55,true)];
      const radios = [0,1,2,3].map(i=>{
        const u = Math.PI/4 + i*Math.PI/2, ca = Math.cos(u), sa = Math.sin(u);
        return mueve(caja(159,-45,133,90),(x,y)=>380+x*ca-y*sa,(x,y)=>452+x*sa+y*ca);
      });
      contornos = [aros,...radios];
    } else if (!contornos.length) {
      ({avance,contornos} = obtiene(mapa,'?',s));
    }
    const a = celda ? Math.min(1,celda/avance) : 1;
    if (celda) {
      contornos = contornos.map(t=>mueve(t,x => x*a+(celda-avance*a)/2,(_,y)=>y));
      avance = celda;
    }
    const path = new Path2D();
    for (const contorno of contornos) agregaContorno(path,contorno);
    const salida = {avance,contornos,path};
    if (alternos.size >= 256) alternos.delete(alternos.keys().next().value);
    alternos.set(key,salida);
    return salida;
  }
  const sinMarca = letra => letra.normalize('NFD').replace(/\p{Mark}/gu,'');
  function acomodoExterno(texto, familia, ejes, cuerpo, visita) {
    const letras = Array.from(String(texto ?? '').normalize('NFC')).filter(letra=>!/^\p{Mark}$/u.test(letra));
    if (!letras.length) return 0;
    if (!familia.fuente) {
      cargaFuente(familia).catch(() => {}); // El consumidor puede esperar la misma promesa o reintentar.
      return acomodoCasa(texto,'GORDA',{},cuerpo,visita);
    }
    const {fuente, variable} = familia;
    const escala = Math.max(0,Number.isFinite(cuerpo) ? cuerpo : 1000)/1000;
    const porLetra = typeof ejes === 'function';
    let x = 0, anterior = '';
    for (const [i,letra] of letras.entries()) {
      const ajuste = porLetra ? ejes(i,letras.length) : ejes;
      const cursiva = ajuste?.cursiva >= .5;
      const postura = cursiva && fuente.i || fuente.r;
      const valor = ajuste?.[variable?.id];
      const t = variable ? Math.round(limita(Number.isFinite(valor) ? valor : variable.def,0,1)*50)/50 : 0;
      const inclinada = cursiva && !fuente.i;
      const signo = letra === '\u00a0' && !postura.indice.has(letra) ? ' ' : letra;
      if (anterior && ajuste?.acomodo !== false) {
        const par = postura.k[anterior+signo] ?? postura.k[sinMarca(anterior)+sinMarca(signo)];
        if (par) x += (Array.isArray(par) ? mezcla(par[0],par[1],t) : par)*escala;
      }
      let dato = signo === '\u00ad' ? blando : preparaExterno(postura,signo,fuente.e,t,inclinada);
      if (!dato) {
        const mono = familia.archivo === 'maquina' || familia.archivo === 'sixtyfour';
        const celda = mono ? preparaExterno(postura,' ',fuente.e,t,inclinada).avance : 0;
        dato = repuesto(signo,celda);
      }
      visita(dato,letra,x,escala,escala,i);
      x += dato.avance*escala;
      if (signo !== '\u00ad') anterior = signo;
    }
    return x;
  }
  function acomodo(texto, familia, ejes, cuerpo, visita) {
    const externa = Object.hasOwn(externas,familia) && externas[familia];
    return externa ? acomodoExterno(texto,externa,ejes,cuerpo,visita) : acomodoCasa(texto,familia,ejes,cuerpo,visita);
  }
  function traza(texto, familia, ejes, cuerpo) {
    const path = new Path2D();
    acomodo(texto, familia, ejes, cuerpo, (dato, _, x, a, d) => {
      if (dato.contornos.length && a > 0) path.addPath(dato.path, {a, d, e: x, f: -BASE * d});
    });
    return path;
  }
  function mide(texto, familia, ejes, cuerpo) {
    const avances = [];
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    const avance = acomodo(texto, familia, ejes, cuerpo, (dato, letra, x, a, d) => {
      if (dato.caja === undefined) dato.caja = cajaTinta(dato.contornos);
      const p = dato.caja;
      const caja = p && {x:x+a*p.x0, y:(p.y0-BASE)*d, ancho:(p.x1-p.x0)*a, alto:(p.y1-p.y0)*d};
      avances.push({letra, x, avance:dato.avance*a, caja});
      if (!p) return;
      x0 = Math.min(x0, x + a * p.x0); x1 = Math.max(x1, x + a * p.x1);
      y0 = Math.min(y0, (p.y0 - BASE) * d); y1 = Math.max(y1, (p.y1 - BASE) * d);
    });
    const caja = x0 === Infinity ? {x: 0, y: 0, ancho: 0, alto: 0}
      : {x: x0, y: y0, ancho: x1 - x0, alto: y1 - y0};
    return {...caja, caja, avance, avances};
  }
  // Cada {letra, indice, pieza, path} lleva el Path2D colocado sobre la línea base.
  // indice identifica el glifo en el renglón y pieza su figura dentro del glifo.
  function piezas(texto, familia, ejes, cuerpo) {
    const resultado = [];
    acomodo(texto, familia, ejes, cuerpo, (dato, letra, x, a, d, indice) => {
      dato.contornos.forEach((contorno, pieza) => {
        const path = new Path2D();
        path.addPath(agregaContorno(new Path2D(), contorno), {a, d, e: x, f: -BASE * d});
        resultado.push({letra, indice, pieza, path});
      });
    });
    return resultado;
  }

  // Tramos M/L/C/Z en px del renglón, con el origen en su línea base.
  function contornos(texto, familia, ejes, cuerpo) {
    const resultado = [];
    acomodo(texto, familia, ejes, cuerpo, (dato, letra, x, a, d, indice) => {
      const tramos = dato.contornos.flatMap(pieza=>mueve(pieza,px=>x+a*px,(_,py)=>d*(py-BASE)));
      resultado.push({letra,indice,tramos});
    });
    return resultado;
  }

  function banda(tipo, ancho, alto, proporción) {
    const grueso = tipo === 'arco' ? .67 : tipo === 'circulo' ? .89 : .93;
    const anchoMáx = ancho * (tipo === 'circulo' ? .86 : .96);
    const altoMáx = alto * grueso;
    const w = Math.min(anchoMáx, altoMáx * proporción * 1.5);
    const h = Math.min(altoMáx, w / proporción * 1.5);
    return [w, h];
  }
  // Una transformación continua en x conserva las contraformas al curvar el renglón.
  function enForma(texto, familia, ejes, forma = {}) {
    const path = new Path2D();
    if (typeof forma === 'string') forma = {tipo: forma};
    const tipo = (forma.tipo ?? 'pildora').normalize('NFD').replace(/\u0301/g, '');
    if (!['pildora', 'circulo', 'arco'].includes(tipo)) throw new RangeError('Forma de FLIP desconocida');
    const {x = 0, y = 0, ancho = tipo === 'circulo' ? 720 : 1000, alto = tipo === 'circulo' ? ancho : 420} = forma;
    const tinta = mide(texto, familia, ejes, 1000);
    if (!(tinta.ancho > 0 && tinta.alto > 0 && ancho > 0 && alto > 0)) return path;
    const [w, h] = banda(tipo, ancho, alto, tinta.ancho / tinta.alto);
    const cx = x + ancho / 2, cy = y + alto / 2;
    const map = (px, py) => {
      const u = (px - tinta.x) / tinta.ancho - .5, v = (py - tinta.y) / tinta.alto - .5;
      const dx = u * w;
      if (tipo === 'arco') return [cx + dx, cy + alto * .30 * (4 * u * u - .46) + v * h * (1 - .44 * u * u)];
      const ejeCápsula = Math.max(0, (ancho - alto) / 2);
      const borde = tipo === 'circulo' ? Math.abs(dx) / (ancho / 2)
        : Math.max(0, Math.abs(dx) - ejeCápsula) / Math.min(ancho / 2, alto / 2);
      const perfil = Math.sqrt(Math.max(.01, 1 - borde * borde));
      return [cx + dx, cy + v * h * perfil];
    };
    const paso = tinta.ancho / 56;
    function línea(ax, ay, bx, by) {
      const n = Math.max(1, Math.ceil(Math.abs(bx - ax) / paso));
      for (let i = 1; i <= n; i++) path.lineTo(...map(mezcla(ax, bx, i / n), mezcla(ay, by, i / n)));
    }
    function curva(p0, p1, p2, p3) {
      const xs = [p0[0], p1[0], p2[0], p3[0]];
      if (Math.max(...xs) - Math.min(...xs) <= paso) {
        path.bezierCurveTo(...map(...p1), ...map(...p2), ...map(...p3));
        return;
      }
      const mitad = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const a = mitad(p0, p1), b = mitad(p1, p2), c = mitad(p2, p3);
      const d = mitad(a, b), e = mitad(b, c), f = mitad(d, e);
      curva(p0, a, d, f);
      curva(f, e, c, p3);
    }
    acomodo(texto, familia, ejes, 1000, (dato, _, ox, sx, sy) => {
      for (const pieza of dato.contornos) {
        let px, py, mx, my;
        for (const [op, ...v] of pieza) {
          if (op === 'Z') {
            línea(px, py, mx, my);
            path.closePath();
            continue;
          }
          const nx = ox + sx * v[v.length - 2], ny = sy * (v[v.length - 1] - BASE);
          if (op === 'M') {
            path.moveTo(...map(nx, ny)); mx = nx; my = ny;
          } else if (op === 'L') línea(px, py, nx, ny);
          else curva([px, py], [ox + sx * v[0], sy * (v[1] - BASE)],
            [ox + sx * v[2], sy * (v[3] - BASE)], [nx, ny]);
          px = nx; py = ny;
        }
      }
    });
    return path;
  }
  globalThis.flipTipos = {familias, mide, traza, piezas, contornos, enForma};
})();
