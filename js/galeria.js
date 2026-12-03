// =======================================================
// GALERÍA DE IMÁGENES Y VISOR (LIGHTBOX)
// =======================================================

let galeriaActual = [];
let indiceActual = 0;
let enfoqueAnterior = null;


// El visor se crea una sola vez, la primera vez que hace falta
function montarLightbox(){

    if(document.getElementById("lightbox")) return;

    const visor = document.createElement("div");

    visor.id = "lightbox";
    visor.className = "lightbox";
    visor.setAttribute("role", "dialog");
    visor.setAttribute("aria-modal", "true");
    visor.setAttribute("aria-label", "Visor de imágenes");
    visor.setAttribute("aria-hidden", "true");

    visor.innerHTML = `

        <button
            class="lightbox-cerrar"
            type="button"
            onclick="cerrarLightbox()"
            aria-label="Cerrar">
            ${icono("cerrar", 24)}
        </button>

        <button
            class="lightbox-flecha izquierda"
            type="button"
            onclick="imagenAnterior(event)"
            aria-label="Imagen anterior">
            ${icono("izquierda", 28)}
        </button>

        <div class="lightbox-marco">
            <span class="spinner spinner-claro"></span>
            <img id="imagenLightbox" class="lightbox-img" alt="">
        </div>

        <button
            class="lightbox-flecha derecha"
            type="button"
            onclick="imagenSiguiente(event)"
            aria-label="Imagen siguiente">
            ${icono("derecha", 28)}
        </button>

        <div id="contadorGaleria" class="contador-galeria"></div>

    `;

    // Pulsar fuera de la imagen cierra el visor
    visor.addEventListener("click", evento => {

        if(
            evento.target === visor ||
            evento.target.classList.contains("lightbox-marco")
        ){
            cerrarLightbox();
        }

    });

    // Gestos: pellizcar para ampliar, doble toque, arrastrar
    // la foto ampliada y deslizar para cambiar de imagen
    activarGestosVisor(visor);

    document.body.appendChild(visor);

}


function abrirGaleria(urls, indice = 0){

    if(!urls || urls.length === 0) return;

    montarLightbox();

    galeriaActual = urls;

    indiceActual =
        Math.min(Math.max(indice, 0), urls.length - 1);

    enfoqueAnterior = document.activeElement;

    const visor = document.getElementById("lightbox");

    visor.classList.add("visible");
    visor.setAttribute("aria-hidden", "false");

    visor.classList.toggle("una-sola", urls.length <= 1);

    document.body.classList.add("sin-scroll");

    mostrarImagenGaleria();

    visor.querySelector(".lightbox-cerrar").focus();

}


function mostrarImagenGaleria(){

    const img = document.getElementById("imagenLightbox");

    if(!img) return;

    const marco = img.parentElement;

    const url = galeriaActual[indiceActual];

    reiniciarZoom(false);

    marco.classList.add("cargando");

    img.onload = img.onerror = () => {

        marco.classList.remove("cargando");

    };

    img.src = url;

    // Si la imagen ya estaba en memoria no hay que esperar
    if(img.complete && img.naturalWidth > 0){

        marco.classList.remove("cargando");

    }

    actualizarContador();

    // Preparamos las imágenes vecinas
    [indiceActual + 1, indiceActual - 1].forEach(i => {

        if(galeriaActual[i]){

            new Image().src = galeriaActual[i];

        }

    });

}


function actualizarContador(){

    const contador = document.getElementById("contadorGaleria");

    if(!contador) return;

    contador.textContent =
        galeriaActual.length > 1
        ? (indiceActual + 1) + " / " + galeriaActual.length
        : "";

}


// Todas las imágenes de una publicación, empezando por la indicada
function abrirImagenGaleria(idNoticia, indice){

    const publicacion = buscarPublicacion(idNoticia);

    if(!publicacion) return;

    const imagenes = obtenerImagenes(publicacion);

    abrirGaleria(
        imagenes.map(imagen => urlDrive(imagen.id, 1600)),
        indice
    );

}


// La imagen principal es la primera que se enseña
function abrirImagenPrincipal(idNoticia){

    const publicacion = buscarPublicacion(idNoticia);

    if(!publicacion) return;

    const imagenes = obtenerImagenes(publicacion);

    if(imagenes.length === 0) return;

    let indice = 0;

    if(publicacion.ImagenPrincipal){

        const posicion =
            imagenes.findIndex(
                imagen => imagen.id === publicacion.ImagenPrincipal
            );

        if(posicion !== -1) indice = posicion;

    }

    abrirImagenGaleria(idNoticia, indice);

}


function imagenAnterior(evento){

    if(evento) evento.stopPropagation();

    if(galeriaActual.length <= 1) return;

    indiceActual =
        (indiceActual - 1 + galeriaActual.length)
        % galeriaActual.length;

    mostrarImagenGaleria();

}


function imagenSiguiente(evento){

    if(evento) evento.stopPropagation();

    if(galeriaActual.length <= 1) return;

    indiceActual =
        (indiceActual + 1) % galeriaActual.length;

    mostrarImagenGaleria();

}


function cerrarLightbox(){

    const visor = document.getElementById("lightbox");

    if(!visor || !visor.classList.contains("visible")) return;

    visor.classList.remove("visible");
    visor.setAttribute("aria-hidden", "true");

    document.body.classList.remove("sin-scroll");

    reiniciarZoom(false);

    galeriaActual = [];
    indiceActual = 0;

    if(enfoqueAnterior && enfoqueAnterior.focus){

        enfoqueAnterior.focus({ preventScroll:true });

    }

}


document.addEventListener("keydown", evento => {

    const visor = document.getElementById("lightbox");

    if(!visor || !visor.classList.contains("visible")) return;

    switch(evento.key){

        case "ArrowLeft":
            imagenAnterior();
            break;

        case "ArrowRight":
            imagenSiguiente();
            break;

        case "Escape":
            cerrarLightbox();
            break;

    }

});


// -------------------------------------------------------
// ZOOM DEL VISOR
// -------------------------------------------------------
// La web no deja ampliar con el zoom del móvil, así que el
// visor tiene su propio zoom:
//  - Pellizcar con dos dedos amplía o reduce la foto.
//  - Doble toque (o doble clic) amplía o vuelve al tamaño normal.
//  - Con la foto ampliada, un dedo la mueve.
//  - Solo se cambia de foto deslizando con UN dedo y con la
//    foto a tamaño normal. Un pellizco nunca pasa de foto.

const ZOOM_MAXIMO = 5;
const ZOOM_DOBLE_TOQUE = 2.5;

let zoom = { s:1, x:0, y:0 };


function imagenVisor(){

    return document.getElementById("imagenLightbox");

}


function aplicarZoom(animado){

    const img = imagenVisor();
    const visor = document.getElementById("lightbox");

    if(!img || !visor) return;

    img.classList.toggle("animando", !!animado);

    img.style.transform =
        zoom.s === 1 && zoom.x === 0 && zoom.y === 0
        ? ""
        : `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.s})`;

    visor.classList.toggle("ampliada", zoom.s > 1);

}


function reiniciarZoom(animado){

    zoom = { s:1, x:0, y:0 };

    aplicarZoom(animado);

}


// Que la foto ampliada no se pueda arrastrar fuera de la pantalla
function limitarZoom(){

    const img = imagenVisor();

    if(!img) return;

    const maxX = Math.max(0, (img.offsetWidth * zoom.s - window.innerWidth) / 2);
    const maxY = Math.max(0, (img.offsetHeight * zoom.s - window.innerHeight) / 2);

    zoom.x = Math.min(maxX, Math.max(-maxX, zoom.x));
    zoom.y = Math.min(maxY, Math.max(-maxY, zoom.y));

}


// Centro de la foto sin ampliar, en coordenadas de pantalla
function centroImagen(){

    const r = imagenVisor().getBoundingClientRect();

    return {
        x: r.left + r.width / 2 - zoom.x,
        y: r.top + r.height / 2 - zoom.y
    };

}


// Amplía manteniendo quieto el punto de la foto que hay bajo "p"
function ampliarEn(p, nuevaEscala, centro, punto){

    centro = centro || centroImagen();

    // Punto de la foto (sin ampliar) que está bajo el dedo
    punto = punto || {
        x: (p.x - centro.x - zoom.x) / zoom.s,
        y: (p.y - centro.y - zoom.y) / zoom.s
    };

    zoom.s = nuevaEscala;
    zoom.x = p.x - centro.x - nuevaEscala * punto.x;
    zoom.y = p.y - centro.y - nuevaEscala * punto.y;

    limitarZoom();

}


function alternarZoom(p){

    if(zoom.s > 1){

        reiniciarZoom(true);

    }else{

        ampliarEn(p, ZOOM_DOBLE_TOQUE);
        aplicarZoom(true);

    }

}


function distanciaDedos(a, b){

    return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);

}


function puntoMedio(a, b){

    return {
        x: (a.clientX + b.clientX) / 2,
        y: (a.clientY + b.clientY) / 2
    };

}


function activarGestosVisor(visor){

    let gesto = null;
    let ultimoToque = { t:0, x:0, y:0 };
    let ultimoGestoTactil = 0;

    function empezarArrastre(dedo, huboVariosDedos){

        gesto = {
            tipo: "uno",
            x0: dedo.clientX,
            y0: dedo.clientY,
            zx0: zoom.x,
            zy0: zoom.y,
            t0: Date.now(),
            variosDedos: huboVariosDedos
        };

    }

    function empezarPellizco(a, b){

        const centro = centroImagen();
        const medio = puntoMedio(a, b);

        gesto = {
            tipo: "pellizco",
            d0: distanciaDedos(a, b),
            s0: zoom.s,
            centro: centro,
            punto: {
                x: (medio.x - centro.x - zoom.x) / zoom.s,
                y: (medio.y - centro.y - zoom.y) / zoom.s
            },
            variosDedos: true
        };

    }

    visor.addEventListener("touchstart", evento => {

        // Los botones (cerrar, flechas) funcionan con su clic normal
        if(evento.target.closest("button")) return;

        ultimoGestoTactil = Date.now();

        if(evento.touches.length >= 2){

            empezarPellizco(evento.touches[0], evento.touches[1]);

        }else if(evento.touches.length === 1){

            empezarArrastre(evento.touches[0], false);

        }

    }, { passive:true });

    visor.addEventListener("touchmove", evento => {

        if(!gesto) return;

        // Que el navegador no haga su propio zoom ni desplazamiento
        evento.preventDefault();

        if(gesto.tipo === "pellizco" && evento.touches.length >= 2){

            const a = evento.touches[0];
            const b = evento.touches[1];

            const escala = Math.min(
                ZOOM_MAXIMO,
                Math.max(1, gesto.s0 * distanciaDedos(a, b) / gesto.d0)
            );

            ampliarEn(puntoMedio(a, b), escala, gesto.centro, gesto.punto);
            aplicarZoom(false);

        }else if(gesto.tipo === "uno" && zoom.s > 1){

            const dedo = evento.touches[0];

            zoom.x = gesto.zx0 + dedo.clientX - gesto.x0;
            zoom.y = gesto.zy0 + dedo.clientY - gesto.y0;

            limitarZoom();
            aplicarZoom(false);

        }

    }, { passive:false });

    visor.addEventListener("touchend", evento => {

        if(!gesto) return;

        // Se ha levantado un dedo del pellizco: el otro sigue moviendo
        if(evento.touches.length === 1){

            empezarArrastre(evento.touches[0], true);
            return;

        }

        if(evento.touches.length > 0) return;

        const dedo = evento.changedTouches[0];

        if(gesto.tipo === "uno" && !gesto.variosDedos){

            const dx = dedo.clientX - gesto.x0;
            const dy = dedo.clientY - gesto.y0;
            const duracion = Date.now() - gesto.t0;

            if(zoom.s === 1 && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.2){

                // Deslizar a tamaño normal: cambiar de foto
                if(dx > 0) imagenAnterior();
                else imagenSiguiente();

            }else if(Math.abs(dx) < 10 && Math.abs(dy) < 10 && duracion < 300){

                // Toque: ¿es el segundo de un doble toque sobre la foto?
                const ahora = Date.now();

                const esDoble =
                    ahora - ultimoToque.t < 320 &&
                    Math.hypot(dedo.clientX - ultimoToque.x, dedo.clientY - ultimoToque.y) < 40;

                if(esDoble && evento.target === imagenVisor()){

                    alternarZoom({ x: dedo.clientX, y: dedo.clientY });
                    ultimoToque = { t:0, x:0, y:0 };

                }else{

                    ultimoToque = { t: ahora, x: dedo.clientX, y: dedo.clientY };

                }

            }

        }

        // Si el pellizco casi no ha ampliado, se vuelve al tamaño normal
        if(zoom.s < 1.05) reiniciarZoom(true);

        gesto = null;

    });

    visor.addEventListener("touchcancel", () => {

        gesto = null;

        if(zoom.s < 1.05) reiniciarZoom(true);

    });

    // Safari (iPhone) tiene sus propios eventos de zoom: se anulan
    ["gesturestart", "gesturechange"].forEach(nombre => {

        visor.addEventListener(nombre, evento => evento.preventDefault());

    });

    // Ordenador: doble clic para ampliar y arrastrar con el ratón
    visor.addEventListener("dblclick", evento => {

        if(evento.target !== imagenVisor()) return;

        // En el móvil el doble toque ya se gestiona arriba; algunos
        // navegadores lanzan además este doble clic y lo deshacía
        if(Date.now() - ultimoGestoTactil < 1000) return;

        alternarZoom({ x: evento.clientX, y: evento.clientY });

    });

    visor.addEventListener("mousedown", evento => {

        if(evento.target !== imagenVisor() || zoom.s === 1) return;

        evento.preventDefault();

        const x0 = evento.clientX;
        const y0 = evento.clientY;
        const zx0 = zoom.x;
        const zy0 = zoom.y;

        function mover(e){

            zoom.x = zx0 + e.clientX - x0;
            zoom.y = zy0 + e.clientY - y0;

            limitarZoom();
            aplicarZoom(false);

        }

        function soltar(){

            window.removeEventListener("mousemove", mover);
            window.removeEventListener("mouseup", soltar);

        }

        window.addEventListener("mousemove", mover);
        window.addEventListener("mouseup", soltar);

    });

}


// -------------------------------------------------------
// TIRA DE MINIATURAS DE UNA NOTICIA
// -------------------------------------------------------

function renderGaleriaImagenes(noticia){

    const imagenes = obtenerImagenes(noticia);

    if(imagenes.length <= 1) return "";

    // La galería no repite la imagen que ya se ve arriba
    const principal = idImagenPrincipal(noticia);

    const miniaturas =
        imagenes.filter(imagen => imagen.id !== principal);

    if(miniaturas.length === 0) return "";

    return `

        <div class="galeria">

            <h3 class="titulo-bloque-pequeno">
                ${icono("imagenes", 20)}
                Galería
            </h3>

            <div class="galeria-tira">

                ${miniaturas.map(imagen => `

                    <button
                        class="miniatura"
                        type="button"
                        onclick="abrirImagenGaleria(
                            '${esc(noticia.ID)}',
                            ${imagenes.indexOf(imagen)}
                        )"
                        aria-label="Ampliar imagen">

                        <img
                            src="${urlDrive(imagen.id, 800)}"
                            alt="Imagen de ${esc(noticia.Titulo)}"
                            loading="lazy"
                            decoding="async">

                    </button>

                `).join("")}

            </div>

        </div>

    `;

}
