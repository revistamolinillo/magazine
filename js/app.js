// =======================================================
// EL MOLINILLO MAGAZINE
// Arranque de la aplicación y carga de datos.
// =======================================================

window.addEventListener("DOMContentLoaded", iniciar);


// -------------------------------------------------------
// ARRANQUE
// -------------------------------------------------------

async function iniciar(){

    modoPreview =
        window.location.pathname.includes("preview.html");

    if(modoPreview){

        document.body.classList.add("modo-preview");

    }

    // La posición al volver la gestiona la propia revista
    if("scrollRestoration" in history){

        history.scrollRestoration = "manual";

    }

    try{

        actualizarBotonTema();

        aplicarTamanoTexto();

        // Vista previa recién enviada desde el gestor: se espera a que
        // GitHub termine de publicar el archivo nuevo antes de cargarlo
        if(modoPreview){

            await esperarPublicacionPreview();

        }

        // 1. Datos
        await cargarDatos();

        // 2. Imagen de la portada (sin esperar más de lo razonable)
        await precargarImagenPortada();

        // 3. Estructura de la página
        montarEstructura();

        history.replaceState(
            {
                vista:"portada",
                edicion:idEdicionLeyendo,
                idx:0,
                scroll:0,
                ctx:{}
            },
            ""
        );

        // 4. Pantalla inicial (¿venimos de un enlace?)
        const parametros =
            new URLSearchParams(window.location.search);

        const noticia = parametros.get("noticia");

        const vista = parametros.get("vista");

        const vistasPermitidas = [
            "secciones",
            "hemeroteca",
            "podcasts",
            "buscador"
        ];

        // Enlace a una edición concreta (compartida desde la hemeroteca)
        const edicionPedida = parametros.get("edicion");

        if(noticia){

            await irANoticia(noticia, { reemplazar:true });

        }else if(
            edicionPedida &&
            /^[A-Za-z0-9_-]+$/.test(edicionPedida) &&
            edicionPedida !== idEdicionLeyendo
        ){

            await abrirEdicion(edicionPedida, "portada", { reemplazar:true });

        }else if(vistasPermitidas.includes(vista)){

            mostrarVista(vista, { reemplazar:true });

        }else{

            mostrarVista("portada", { reemplazar:true });

        }

        // 5. Ya podemos quitar la pantalla de carga
        requestAnimationFrame(() => {

            requestAnimationFrame(ocultarPantallaCarga);

        });

        registrarServiceWorker();

    }catch(error){

        console.error("Error cargando la revista:", error);

        mostrarErrorCarga();

    }

}


// -------------------------------------------------------
// ESPERA DE LA VISTA PREVIA
//
// El gestor abre preview.html?espera=90 (segundos). GitHub
// tarda un rato en publicar el archivo nuevo de la vista previa;
// si se cargara al momento, saldría a veces la versión anterior.
// Aquí se enseña una cuenta atrás en la pantalla de carga y solo
// después se cargan los datos. Sin ?espera, no espera nada.
// -------------------------------------------------------

async function esperarPublicacionPreview(){

    const parametros = new URLSearchParams(window.location.search);

    const segundos = parseInt(parametros.get("espera"), 10);

    if(!(segundos > 0)) return;

    const pantalla = document.getElementById("pantalla-carga");

    if(!pantalla) return;

    const contenido = pantalla.querySelector(".carga-contenido");
    const texto = pantalla.querySelector(".carga-texto");
    const puntos = pantalla.querySelector(".carga-puntos");

    const cuenta = document.createElement("p");
    cuenta.className = "carga-cuenta";

    const nota = document.createElement("p");
    nota.className = "carga-nota";
    nota.textContent =
        "Tu vista previa se está publicando. No cierres esta pestaña: se abrirá sola.";

    if(contenido){

        contenido.insertBefore(cuenta, puntos);
        contenido.insertBefore(nota, puntos);

    }

    if(texto) texto.textContent = "Publicando la vista previa…";

    // Se calcula con la hora real (no restando 1 cada segundo), así la
    // cuenta es exacta aunque el navegador frene los avisos de una
    // pestaña que está en segundo plano.
    const fin = Date.now() + Math.min(segundos, 600) * 1000;

    await new Promise(resolve => {

        const pintar = () => {

            const restante = Math.max(0, Math.ceil((fin - Date.now()) / 1000));

            const minutos = Math.floor(restante / 60);
            const resto = String(restante % 60).padStart(2, "0");

            cuenta.textContent = minutos + ":" + resto;

            if(restante <= 0){

                clearInterval(reloj);

                resolve();

            }

        };

        const reloj = setInterval(pintar, 250);

        pintar();

    });

    cuenta.remove();
    nota.remove();

    if(texto) texto.textContent = "Abriendo la vista previa…";

}


// -------------------------------------------------------
// PANTALLA DE CARGA
// -------------------------------------------------------

function ocultarPantallaCarga(){

    window.revistaLista = true;

    const pantalla = document.getElementById("pantalla-carga");

    if(!pantalla) return;

    pantalla.classList.add("oculta");

    setTimeout(() => pantalla.remove(), 500);

    cargarOneSignal();

}


// El SDK de OneSignal se pide ahora, no antes: así, si alguna red
// (por ejemplo la de un centro educativo, con sus propios filtros)
// bloquea o frena esa conexión en concreto, la revista ya se ve
// en pantalla de todas formas y no se queda esperando por ella.
function cargarOneSignal(){

    if(modoPreview) return;

    if(document.querySelector('script[src*="OneSignalSDK"]')) return;

    window.oneSignalCargaIniciada = Date.now();

    const script = document.createElement("script");

    script.src = "https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js";
    script.defer = true;

    document.head.appendChild(script);

}


function mostrarErrorCarga(){

    const pantalla = document.getElementById("pantalla-carga");

    if(!pantalla) return;

    pantalla.classList.add("con-error");

    const texto = pantalla.querySelector(".carga-texto");

    if(texto){

        texto.textContent =
            "No se ha podido cargar la revista. Comprueba tu conexión.";

    }

    const puntos = pantalla.querySelector(".carga-puntos");

    if(puntos){

        puntos.innerHTML = `
            <button
                class="boton boton-primario"
                type="button"
                onclick="window.location.reload()">
                Intentarlo de nuevo
            </button>
        `;

    }

}


// -------------------------------------------------------
// CARGA DE DATOS
// -------------------------------------------------------

// Las fichas de la edición actual y de la hemeroteca cambian
// a menudo: se piden siempre frescas.
async function pedirJSON(url, fresco = true){

    const direccion =
        fresco
        ? url + "?v=" + Date.now()
        : url;

    const respuesta = await fetch(
        direccion,
        fresco ? { cache:"no-store" } : undefined
    );

    if(!respuesta.ok){

        throw new Error("HTTP " + respuesta.status + " en " + url);

    }

    return respuesta.json();

}


async function cargarDatos(){

    datosEdicionesCargadas = {};

    const archivo =
        modoPreview
        ? CONFIG.urlDatosPreview
        : CONFIG.urlDatos;

    const datos = await pedirJSON(archivo);

    idEdicionActual = datos.id;

    datosEdicionesCargadas[datos.id] = datos;

    aplicarEdicion(datos);

    await cargarHemeroteca();

    await cargarTodasLasNoticias();

    prepararIndiceBusqueda();

}


function numeroEdicion(id){

    const numero = parseInt(String(id || "").replace(/\D/g, ""), 10);

    return Number.isFinite(numero) ? String(numero) : "";

}


function ordenDe(publicacion){

    const numero = Number(publicacion.Orden);

    return (
        publicacion.Orden !== "" &&
        publicacion.Orden !== null &&
        publicacion.Orden !== undefined &&
        Number.isFinite(numero)
    )
        ? numero
        : 9999;

}


// Deja lista una edición para leerla:
// portada, noticias y podcasts
function aplicarEdicion(datos){

    datos.noticias = datos.noticias || [];

    datosEdicionActual = datos;

    idEdicionLeyendo = datos.id;

    edicion.mes = datos.mes || "";
    edicion.curso = datos.curso || "";
    edicion.numero = numeroEdicion(datos.id);

    if(datos.portada){

        edicion.portada = {
            titulo: datos.portada.Titulo || "",
            entradilla: datos.portada.Entradilla || "",
            imagen: obtenerImagenPortadaEdicion(datos),
            seccion: datos.portada.Seccion || ""
        };

    }else{

        edicion.portada = {
            titulo:"",
            entradilla:"",
            imagen:"",
            seccion:""
        };

    }

    noticias.length = 0;
    podcasts.length = 0;

    datos.noticias.forEach(publicacion => {

        publicacion.Edicion = datos.id;

        if(esPodcast(publicacion)){

            podcasts.push(publicacion);

        }else{

            noticias.push(publicacion);

        }

    });

    noticias.sort((a, b) => ordenDe(a) - ordenDe(b));
    podcasts.sort((a, b) => ordenDe(a) - ordenDe(b));

}


// La imagen de la portada, por orden de preferencia
function obtenerImagenPortadaEdicion(datos){

    if(!datos) return "";

    const lista = datos.noticias || [];

    const portada = datos.portada || {};

    let noticiaPortada = null;

    // Primero se localiza por identificador...
    if(portada.ID){

        noticiaPortada =
            lista.find(n => String(n.ID) === String(portada.ID));

    }

    // ...y si no, por el título
    if(!noticiaPortada && portada.Titulo){

        noticiaPortada =
            lista.find(n =>
                n.Titulo &&
                n.Titulo.trim().toLowerCase() ===
                portada.Titulo.trim().toLowerCase()
            );

    }

    const candidatas = [

        noticiaPortada && noticiaPortada.ImagenPrincipal,

        portada.ImagenPrincipal,

        portada.ImagenPortada

    ];

    for(const candidata of candidatas){

        if(candidata && String(candidata).trim() !== ""){

            return String(candidata).trim();

        }

    }

    // Último recurso: la primera imagen de la noticia
    if(noticiaPortada){

        const imagenes = obtenerImagenes(noticiaPortada);

        if(imagenes.length > 0) return imagenes[0].id;

    }

    return "";

}


async function cargarHemeroteca(){

    try{

        const datos = await pedirJSON(CONFIG.urlHemeroteca);

        hemeroteca = Array.isArray(datos) ? datos : [];

    }catch(error){

        console.error("Error cargando la hemeroteca:", error);

        hemeroteca = [];

    }

    // En vista previa, la edición publicada todavía no está en
    // la hemeroteca (se añadirá al publicar de verdad). Para que
    // la vista previa sea fiel, se carga revista.json y se mete
    // como si ya estuviera en la hemeroteca.
    if(modoPreview){

        try{

            const publicada = await pedirJSON(CONFIG.urlDatos);

            if(
                publicada &&
                publicada.id &&
                publicada.id !== idEdicionActual &&
                !hemeroteca.some(e => e.id === publicada.id)
            ){

                hemeroteca.push({
                    id:        publicada.id,
                    nombre:    publicada.mes || "",
                    curso:     publicada.curso || "",
                    imagen:    obtenerImagenPortadaEdicion(publicada),
                    articulos: (publicada.noticias || []).length
                });

                // Guardar en caché para que al pulsar en ella en
                // la hemeroteca no busque data/ediciones/ID.json
                // (que puede no existir o tener datos antiguos)
                datosEdicionesCargadas[publicada.id] = publicada;

            }

        }catch(error){

            console.warn("No se pudo añadir la edición publicada a la hemeroteca:", error);

        }

    }

    // Las portadas se van preparando en segundo plano
    hemeroteca.forEach(edicionLista => {

        if(edicionLista.imagen){

            new Image().src = urlDrive(edicionLista.imagen, 900);

        }

    });

}


// Reúne el contenido de todas las ediciones
// (para el buscador y para los podcasts)
async function cargarTodasLasNoticias(){

    todasLasNoticias = [];
    todosLosPodcasts = [];

    // Un mismo contenido puede aparecer en varias ediciones:
    // solo se cuenta una vez (la edición más reciente)
    const vistos = new Set();

    const anadir = datos => {

        (datos.noticias || []).forEach(publicacion => {

            publicacion.Edicion = datos.id;

            const clave = String(publicacion.ID);

            if(vistos.has(clave)) return;

            vistos.add(clave);

            todasLasNoticias.push(publicacion);

            if(esPodcast(publicacion)){

                todosLosPodcasts.push(publicacion);

            }

        });

    };

    anadir(datosEdicionesCargadas[idEdicionActual]);

    const pendientes =
        hemeroteca.filter(e => e.id !== idEdicionActual);

    // Todas las ediciones a la vez
    const resultados = await Promise.all(

        pendientes.map(async edicionLista => {

            // Si ya está cargada (en la vista previa, la edición
            // publicada ahora mismo), no se vuelve a pedir: su
            // archivo en data/ediciones/ todavía no existe
            if(datosEdicionesCargadas[edicionLista.id]){

                return datosEdicionesCargadas[edicionLista.id];

            }

            try{

                return await pedirJSON(
                    "data/ediciones/" + edicionLista.id + ".json",
                    false
                );

            }catch(error){

                console.warn(
                    "No se pudo cargar la edición",
                    edicionLista.id,
                    error
                );

                return null;

            }

        })

    );

    resultados.forEach((datos, i) => {

        if(!datos) return;

        datosEdicionesCargadas[pendientes[i].id] = datos;

        anadir(datos);

    });

}


// La imagen de la portada es lo primero que se ve:
// se espera a que llegue, pero nunca más de 3 segundos
function precargarImagenPortada(){

    const url = urlDrive(edicion.portada.imagen, 1600);

    if(!url) return Promise.resolve();

    const carga = new Promise(resolve => {

        const imagen = new Image();

        imagen.onload = imagen.onerror = () => resolve();

        imagen.src = url;

    });

    const limite = new Promise(resolve => setTimeout(resolve, 3000));

    return Promise.race([carga, limite]);

}


// -------------------------------------------------------
// SERVICE WORKER Y NUEVAS EDICIONES
// -------------------------------------------------------

function registrarServiceWorker(){

    if(!("serviceWorker" in navigator) || modoPreview) return;

    navigator.serviceWorker
        .register("./service-worker.js")
        .catch(error => {

            console.error("Error registrando Service Worker:", error);

        });

}


if("serviceWorker" in navigator){

    // Si el propio código (VERSION) ha cambiado de verdad respecto a
    // la última vez que se vio en este navegador, se recarga sola una
    // vez. No se usa "controllerchange" para esto: ese aviso también
    // puede saltar por motivos ajenos (por ejemplo, el registro
    // interno de OneSignal), y produciría recargas sin motivo real.
    navigator.serviceWorker.addEventListener("message", evento => {

        if(evento.data && evento.data.tipo === "SW_VERSION"){

            let anterior = null;

            try{
                anterior = localStorage.getItem("molinillo-sw-version");
            }catch(error){
                // Si no se puede leer, simplemente no se compara
            }

            try{
                localStorage.setItem("molinillo-sw-version", evento.data.version);
            }catch(error){
                // Si no se puede guardar, no pasa nada grave
            }

            const esVersionNueva =
                anterior !== null &&
                anterior !== evento.data.version;

            if(esVersionNueva && !modoPreview){

                // Si todavía se está viendo la pantalla de "Preparando
                // la revista...", se recarga en el acto: como el
                // usuario no ha visto nada todavía, no hay nada que
                // "se note". Si ya se ha quitado esa pantalla (la
                // persona ya está leyendo), se mantiene el margen de
                // 10 segundos para no interrumpir de golpe.
                if(!window.revistaLista){

                    window.location.reload();

                    return;

                }

                const ultima = Number(sessionStorage.getItem("molinillo-ultima-recarga") || 0);
                const ahora = Date.now();

                if(ahora - ultima >= 10000){

                    sessionStorage.setItem("molinillo-ultima-recarga", String(ahora));

                    window.location.reload();

                }

            }

        }

    });

    navigator.serviceWorker.addEventListener("message", evento => {

        if(
            evento.data &&
            evento.data.tipo === "NUEVA_EDICION"
        ){

            toast("Hay una edición nueva de la revista.", {
                accion:"Ver ahora",
                alAccion:() => window.location.reload(),
                duracion:12000
            });

        }

    });

}


// Si la revista se deja abierta (por ejemplo en el móvil) y mientras
// tanto se publica algo nuevo, al volver a ella se avisa.
let ultimaComprobacion = Date.now();
let avisadaNuevaEdicion = false;


document.addEventListener("visibilitychange", () => {

    if(document.visibilityState === "visible"){

        comprobarNuevaEdicion();

    }

});


async function comprobarNuevaEdicion(){

    const DIEZ_MINUTOS = 10 * 60 * 1000;

    if(
        modoPreview ||
        avisadaNuevaEdicion ||
        !datosEdicionesCargadas[idEdicionActual] ||
        Date.now() - ultimaComprobacion < DIEZ_MINUTOS
    ){
        return;
    }

    ultimaComprobacion = Date.now();

    try{

        const datos = await pedirJSON(CONFIG.urlDatos);

        const actual = datosEdicionesCargadas[idEdicionActual];

        const hayCambios =
            datos.id !== actual.id ||
            (datos.fechaPublicacion || "") !== (actual.fechaPublicacion || "");

        if(hayCambios){

            avisadaNuevaEdicion = true;

            toast("Hay contenido nuevo en la revista.", {
                accion:"Ver ahora",
                alAccion:() => window.location.reload(),
                duracion:15000
            });

        }

    }catch(error){

        // Sin conexión: no pasa nada, se comprobará otro día

    }

}


// -------------------------------------------------------
// CONEXIÓN
// -------------------------------------------------------

window.addEventListener("offline", () => {

    toast("Sin conexión. Puedes seguir viendo lo que ya has abierto.", {
        duracion:5000
    });

});

window.addEventListener("online", () => {

    toast("Conexión recuperada");

});


// (Compartir está en js/compartir.js)


// -------------------------------------------------------
// CONTACTO
// -------------------------------------------------------

function contactarConNosotros(){

    const correo = CONFIG.correoContacto;

    const asunto =
        encodeURIComponent("Contacto - " + CONFIG.nombreRevista);

    const cuerpo =
        encodeURIComponent("Hola, " + CONFIG.nombreRevista + ":\n\n");

    const esMovil =
        /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

    // En el móvil se abre la aplicación de correo
    if(esMovil){

        window.location.href =
            `mailto:${correo}?subject=${asunto}&body=${cuerpo}`;

        return;

    }

    // En el ordenador se abre Gmail
    window.open(
        `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(correo)}&su=${asunto}&body=${cuerpo}`,
        "_blank",
        "noopener"
    );

}


// -------------------------------------------------------
// INSTALAR LA REVISTA (PWA)
// -------------------------------------------------------

let instalacionPWA = null;


function estaInstalada(){

    return (
        window.matchMedia("(display-mode: standalone)").matches ||
        window.navigator.standalone === true
    );

}


window.addEventListener("beforeinstallprompt", evento => {

    // Guardamos el aviso para lanzarlo cuando se pulse el botón
    evento.preventDefault();

    instalacionPWA = evento;

});


window.addEventListener("appinstalled", () => {

    instalacionPWA = null;

    actualizarBotonInstalacion();

    toast("Revista instalada");

});


// -------------------------------------------------------
// NOTIFICACIONES DE NUEVAS EDICIONES (OneSignal)
// -------------------------------------------------------

async function activarNotificaciones(){

    if(!estaInstalada()){

        toast("Esto solo está disponible con la revista instalada como app.");

        return;

    }

    if(typeof OneSignal === "undefined"){

        const esperando =
            Date.now() - (window.oneSignalCargaIniciada || Date.now());

        if(esperando < 8000){

            toast("Todavía se está cargando. Prueba otra vez en unos segundos.");

        }else{

            toast(
                "No se ha podido conectar con el servicio de notificaciones. " +
                "Algunas redes (por ejemplo la de un centro educativo) lo bloquean: " +
                "prueba con datos móviles o con otra conexión.",
                { duracion:7000 }
            );

        }

        return;

    }

    try{

        const yaActivadas = OneSignal.User.PushSubscription.optedIn;

        if(yaActivadas){

            // Ya estaban activadas: este mismo botón las desactiva
            await OneSignal.User.PushSubscription.optOut();

            toast("Notificaciones desactivadas");

        }else{

            if(Notification.permission === "denied"){

                toast("Las notificaciones están bloqueadas para esta web. Actívalas desde los ajustes del navegador.");

                return;

            }

            await OneSignal.Notifications.requestPermission();

            if(!OneSignal.Notifications.permission){

                toast("No se ha activado el aviso");

                return;

            }

            await OneSignal.User.PushSubscription.optIn();

            toast("Listo: te avisaremos cuando salga una edición nueva");

        }

        actualizarBotonNotificaciones();

    }catch(error){

        toast("No se pudo cambiar el ajuste: " + error.message);

    }

}


// Último estado conocido de los avisos en este dispositivo. Sirve para
// pintar el interruptor bien desde el primer instante, sin esperar a
// que OneSignal termine de cargar.
function avisosGuardados(){

    try{

        return localStorage.getItem("molinillo-avisos") === "1";

    }catch(error){

        return false;

    }

}


function actualizarBotonNotificaciones(){

    const boton = document.getElementById("boton-notificaciones");

    if(!boton || typeof OneSignal === "undefined") return;

    const activadas = !!OneSignal.User.PushSubscription.optedIn;

    try{

        localStorage.setItem("molinillo-avisos", activadas ? "1" : "0");

    }catch(error){

        // Si no se puede guardar, el interruptor funciona igual

    }

    // Solo se cambian clases y textos (no se vuelve a crear el botón),
    // para que el deslizador se mueva con animación.
    boton.classList.toggle("activo", activadas);

    boton.setAttribute("aria-checked", String(activadas));

    const subtitulo = boton.querySelector("small");

    if(subtitulo){

        subtitulo.textContent = activadas ? "Activados" : "Desactivados";

    }

    const icono_ = boton.querySelector(".interruptor-icono");

    if(icono_){

        icono_.innerHTML = icono(activadas ? "campana" : "campanaOff", 20);

    }

}


async function instalarPWA(){

    if(estaInstalada()){

        mostrarMensajeInstalada();

        return;

    }

    // iPhone / iPad
    if(/iphone|ipad|ipod/i.test(navigator.userAgent)){

        mostrarInstruccionesIOS();

        return;

    }

    // Android / ordenador con instalación directa
    if(instalacionPWA){

        instalacionPWA.prompt();

        const resultado = await instalacionPWA.userChoice;

        if(resultado.outcome === "accepted"){

            actualizarBotonInstalacion();

        }

        instalacionPWA = null;

        return;

    }

    // Navegadores sin instalación directa
    mostrarInstruccionesGenericas();

}


function actualizarBotonInstalacion(){

    const boton = document.getElementById("boton-instalar-app");

    if(!boton) return;

    if(estaInstalada()){

        boton.innerHTML = `${icono("check", 18)} Revista instalada`;

        boton.disabled = true;

    }

}


function mostrarMensajeInstalada(){

    abrirModal({
        icono:"check",
        titulo:"Revista instalada",
        html:`
            <p class="modal-texto">
                <strong>${esc(CONFIG.nombreRevista)}</strong>
                ya está instalada en este dispositivo.
                Ábrela desde tu pantalla de inicio o tus aplicaciones.
            </p>
        `
    });

}


function mostrarInstruccionesIOS(){

    abrirModal({
        icono:"movil",
        titulo:"Instala la revista",
        html:`
            <p class="modal-texto">
                Ten <strong>${esc(CONFIG.nombreRevista)}</strong>
                siempre a mano en tu iPhone o iPad.
            </p>

            <ol class="pasos">

                <li>
                    <span class="paso-numero">1</span>
                    <span>
                        <strong>Pulsa Compartir</strong>
                        en la barra de Safari.
                    </span>
                </li>

                <li>
                    <span class="paso-numero">2</span>
                    <span>
                        Elige <strong>«Añadir a pantalla de inicio»</strong>.
                    </span>
                </li>

                <li>
                    <span class="paso-numero">3</span>
                    <span>
                        Confirma pulsando <strong>«Añadir»</strong>.
                    </span>
                </li>

            </ol>
        `
    });

}


function mostrarInstruccionesGenericas(){

    abrirModal({
        icono:"movil",
        titulo:"Instala la revista",
        html:`
            <p class="modal-texto">
                Tu navegador no ofrece la instalación con un solo botón,
                pero puedes hacerlo desde su menú:
            </p>

            <ol class="pasos">

                <li>
                    <span class="paso-numero">1</span>
                    <span>
                        Abre el <strong>menú del navegador</strong>
                        (los tres puntos o las tres rayas).
                    </span>
                </li>

                <li>
                    <span class="paso-numero">2</span>
                    <span>
                        Busca <strong>«Instalar aplicación»</strong>
                        o <strong>«Añadir a pantalla de inicio»</strong>.
                    </span>
                </li>

            </ol>
        `
    });

}
