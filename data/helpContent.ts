export type AppHelpView =
  | 'dashboard'
  | 'units'
  | 'unit-detail'
  | 'settings'
  | 'control-center'
  | 'client-control-center'
  | 'reports'
  | 'audit-logs'
  | 'operations-dashboard'
  | 'assets-catalog'
  | 'retenes'
  | 'night-supervision'
  | 'supervision-planning'
  | 'headcount'
  | 'vacations'
  | 'trainings'
  | 'archive'
  | 'workers-management'
  | 'ats-reception'
  | 'ats-presentations'
  | 'hr-opalosis'
  | 'inventory'
  | 'warehouse-orders'
  | 'billing'
  | 'quotes';

export interface HelpSection {
  heading: string;
  body: string;
  steps?: string[];
  tips?: string[];
}

export interface HelpTopic {
  id: AppHelpView | 'overview';
  title: string;
  navLabel: string;
  summary: string;
  sections: HelpSection[];
}

export const HELP_TOPICS: HelpTopic[] = [
  {
    id: 'overview',
    title: 'Cómo funciona OpsFlow',
    navLabel: 'Inicio / General',
    summary:
      'OpsFlow es el sistema operativo para gestionar unidades de servicio, personal, asistencia, vacaciones, retenes y flujos ATS/RRHH desde un solo lugar.',
    sections: [
      {
        heading: 'Navegación',
        body: 'Use el menú lateral izquierdo para cambiar de módulo. En móvil, abra el menú con el ícono de tres líneas. La opción Ayuda (ícono ?) está siempre disponible y se adapta a la pantalla en la que se encuentre.',
        tips: [
          'Los módulos visibles dependen de su rol y permisos.',
          'Inventario agrupa productos, almacenes, compras, pedidos, asignaciones y movimientos. Pedidos al almacén es otra pantalla: ahí operaciones arma el pedido del mes sin entrar a Inventario.',
          'Puede cerrar sesión desde el menú del usuario al pie de la barra lateral.',
        ],
      },
      {
        heading: 'Roles principales',
        body: 'Cada usuario tiene un rol que define qué puede ver y editar.',
        steps: [
          'SUPER_ADMIN / ADMIN: acceso completo, configuración y auditoría.',
          'OPERATIONS / OPERATIONS_SUPERVISOR: operación diaria de unidades, retenes, ATS y vacaciones. Desde la logística de la unidad piden materiales al almacén y asignan los equipos a cada trabajador. En Pedidos al almacén arman el pedido general del mes, aunque no tengan permiso de Inventario.',
          'WAREHOUSE_ADMIN (Almacén Admin): controla el inventario completo, ve el cuadre por empresa, autoriza los pedidos de las unidades y despacha el stock. No hace falta que sea administrador general.',
          'CLIENT: vista limitada a dashboard, unidades asignadas, centro de control, headcount, consulta de vacaciones, certificados de capacitación (consulta y PDF) y descarga del Unit Book (sin ver ni editar el contenido).',
        ],
      },
      {
        heading: 'Flujo típico de trabajo',
        body: 'La operación diaria suele seguir este orden:',
        steps: [
          'Revisar el Dashboard o el Centro de Control para el estado general.',
          'Entrar a una Unidad para personal, asistencia, bitácora o requerimientos.',
          'Gestionar Retenes, Vacaciones, Supervisión de campo, Supervisión Nocturna, pedidos al almacén o Inventario según la necesidad del día.',
          'En Presentaciones ATS: revisar ficha, aprobar o rechazar candidatos a entrevista.',
          'Solo si el aprobado iniciará labores: registrar en unidad (fecha de ingreso) y luego Envío Opalosis.',
        ],
        tips: [
          'Recepción ATS es un proceso antiguo (solo consulta). El flujo activo de candidatos es Presentaciones ATS.',
          'Aprobar en Presentaciones no crea al trabajador ni dispara Opalosis; eso ocurre al registrar en una unidad.',
        ],
      },
    ],
  },
  {
    id: 'dashboard',
    title: 'Dashboard',
    navLabel: 'Dashboard',
    summary:
      'Vista resumen del estado operativo: unidades activas, personal, alertas e indicadores clave.',
    sections: [
      {
        heading: 'Para qué sirve',
        body: 'El Dashboard concentra métricas de unidades, trabajadores por turno, rotación, retenes y actividad reciente para tener una lectura rápida del día.',
      },
      {
        heading: 'Cómo usarlo',
        steps: [
          'Revise las tarjetas superiores (unidades, personal, incidencias).',
          'En Rotación histórica, filtre por uno o varios clientes para ver 12 meses de rotación, ingreso y salida. El interruptor Rotación ajustada cambia la base: apagado usa el personal activo al cierre (tasa real de planilla); encendido usa, en cada mes, el requerimiento del headcount que regía en esa fecha.',
          'En Ausentismo, use los mismos filtros de cliente y unidad. El cuadro junta las faltas de Mattermost con las asignaciones de retenes: cada retén usado cuenta como falta cubierta y no se duplica si ese día la unidad ya estaba cubierta.',
          'Debajo del mapa y de las últimas actividades críticas, Motivos de cese agrupa por el motivo de la lista. Use los mismos filtros de cliente y unidad que Rotación histórica y Ausentismo. El detalle libre no crea una categoría; un texto antiguo escrito en lugar del motivo entra en Otro. Elija 12 meses, este año, todo, o un desde y hasta.',
          'Use el mapa o listados para ir directo a una unidad (clic en la unidad).',
          'Pase el cursor sobre indicadores para ver el detalle del cálculo cuando esté disponible.',
        ],
        tips: [
          'Los usuarios CLIENT ven una versión filtrada según sus unidades visibles.',
        ],
      },
    ],
  },
  {
    id: 'control-center',
    title: 'Centro de Control',
    navLabel: 'Centro de Control',
    summary:
      'Tablero operativo de unidades y personal de gestión para seguimiento en tiempo casi real.',
    sections: [
      {
        heading: 'Para qué sirve',
        body: 'Permite ver y actualizar el estado de las unidades, cobertura y personal de gestión asignado sin entrar unidad por unidad.',
      },
      {
        heading: 'Cómo usarlo',
        steps: [
          'Busque o filtre la unidad que necesita.',
          'Revise estado, contacto y personal de gestión asociado.',
          'Actualice información según su permiso de edición.',
        ],
        tips: [
          'En pantallas pequeñas el panel ocupa todo el alto disponible; use el menú para salir a otros módulos.',
        ],
      },
    ],
  },
  {
    id: 'units',
    title: 'Unidades',
    navLabel: 'Unidades',
    summary:
      'Listado de sedes/servicios. Desde aquí se abre el detalle completo de cada unidad.',
    sections: [
      {
        heading: 'Para qué sirve',
        body: 'Las unidades son el núcleo de OpsFlow. Cada una agrupa personal, asistencia, logística, documentos, planos y requerimientos del cliente.',
      },
      {
        heading: 'Cómo usarlo',
        steps: [
          'Use el buscador para filtrar por nombre o cliente.',
          'Haga clic en una unidad para abrir su ficha detalle.',
          'Si tiene permisos, cree unidades nuevas desde el botón correspondiente.',
        ],
        tips: [
          'Hay dos clases: Operaciones (campo) y BPO (servicios administrativos). Las pestañas del detalle cambian según la clase.',
          'Las unidades desactivadas no aparecen en la operación diaria.',
        ],
      },
    ],
  },
  {
    id: 'unit-detail',
    title: 'Detalle de Unidad',
    navLabel: 'Detalle de Unidad',
    summary:
      'Ficha completa de una unidad: personal, turnos/rostering, vacaciones, asistencia, logística, bitácora y más.',
    sections: [
      {
        heading: 'Pestañas principales',
        body: 'Según el tipo de unidad (Operaciones o BPO) verá un conjunto distinto de pestañas. En General se crean los turnos de esa sede, cada uno con su nombre y su horario. Puede haber dos turnos de Tarde si los rangos son distintos, y otra unidad del mismo cliente puede tener un catálogo diferente.',
        steps: [
          'General: datos base, estado, responsables y turnos de esa unidad (nombre, franja y horario).',
          'Personal: trabajadores asignados, altas, ceses y perfiles.',
          'Asistencia: novedades del día y el tareo que las suma para nómina. Ahí se importa el informe de SIA.',
          'Vacaciones: control de goce por persona en la unidad. El cliente solo consulta Saldos y Control y el Calendario, sin modificar.',
          'Variables: conceptos variables de compensación (si aplica).',
          'Logística: pedidos al almacén central, asignación de equipos a trabajadores y el inventario propio de la unidad (equipos y materiales).',
          'Supervisión / Actividades: bitácora de eventos e incidencias. Por defecto se ven los últimos 30 días. En Configuración → Clientes puede activar el historial completo para un cliente.',
          'Plano: planos y ubicación.',
          'Requerimientos: solicitudes del cliente, y los reclamos o incidencias que llegan del formulario público de esa unidad. El enlace se crea solo si se necesita, autoriza DNI y no abre OpsFlow. Un reclamo o una incidencia del enlace se envía solo con al menos una foto o un video. En Clinica Detecta, cada caso del formulario también se publica en el canal Supervisión Detecta de Mattermost. Las respuestas de ese hilo aparecen en el chat de discusión con el nombre de quien escribió. Supervisión, administración y coordinación pueden borrar un comentario para que el cliente no lo vea. El reporte del periodo separa reclamos, incidencias y otros casos.',
          'Documentos: archivos de la unidad.',
          'Plan de trabajo: turnos, horarios y actividades de la unidad, con cronograma y PDF.',
          'Unit Book: folleto de incorporación (objetivo, fotos, equipo) para candidatos nuevos.',
          'Contactos / Bancos: solo en unidades BPO.',
        ],
      },
      {
        heading: 'Excel de marcaciones',
        body: 'El Excel solo sirve para cargar. Cada marca que cruza con un trabajador activo se guarda en su registro, y de ahí salen el consolidado, la evolución, el tareo y la facturación. El archivo puede quedar como historial de la carga; no hace falta volver a abrirlo.',
      },
      {
        heading: 'Asistencia: novedades y tareo',
        body: 'En la unidad, Asistencia abre el tareo en dos pasos. El paso 1 es la grilla de novedades: cada trabajador y cada día tiene una asistencia y, si hace falta, varias marcas de horas. El paso 2 suma el valor de esas marcas en las columnas que después usa nómina. La leyenda y el Editor de claves muestran el emoticon, el nombre y la columna donde suma cada una.',
        steps: [
          'Elija Desde y Hasta. Actualizar vuelve a leer ese rango. La grilla muestra a los activos y también a quien cesó dentro de esas fechas, para que se vean su falta y su cese. Quien está archivado no aparece.',
          'En Novedades, el clic, el arrastre, Shift o Ctrl+clic seleccionan celdas. Doble clic o Aplicar clave escribe la marca. Supr, Backspace o Limpiar celdas la quitan.',
          'Una celda tiene la asistencia del día y, aparte, todas las marcas de horas que hagan falta, cada una con su cantidad. Un turno de 8 horas no lleva horas extra. Uno de 10 o de 12 las lleva, para que el tareo y la liquidación sepan la jornada. Doble clic muestra ese desglose: se puede agregar o quitar marcas. El comentario es opcional. La cantidad la escribe usted, o llega ya traducida desde SIA. La entrada y la salida no la calculan.',
          'Editor de claves cambia el nombre, el emoticon, si cuenta presentismo y en qué columna del tareo suma. Hay más emoticonos que antes. Las dos tarjetas rojas identifican un cese. Si elige un icono que ya usa otra clave, el editor avisa y no lo asigna. Una clave de sistema no se elimina: se desactiva si no se usa.',
          'Leyenda muestra las claves activas para reconocer el emoticon en la grilla.',
          'Exportar novedades descarga la matriz con emoticonos, el detalle día por día y la leyenda. En el detalle, Origen dice Manual, Sugerido o SIA.',
          'En el paso Tareo, cada columna suma los valores del rango. Tipo de tareo sale en el Excel de nómina. Exportar Excel nómina descarga ese consolidado.',
        ],
        tips: [
          'Al pasar el cursor sobre una celda se ve la clave y el origen: carga manual, autocompletado del Consolidado o SIA con su código.',
        ],
      },
      {
        heading: 'Importar el informe asistencial de SIA',
        body: 'Importar SIA lee el Excel que sale de SIA, el informe asistencial. No trae la hora del reloj. Trae, por cada día, el código de tipo de marca. OpsFlow lo escribe en Novedades con sus propias claves. El personal se cruza por número de documento, dentro de la unidad que tiene abierta. Un DNI con ceros a la izquierda, como 08005792, coincide con 8005792.',
        steps: [
          'Abra la unidad → Asistencia → 1. Novedades → Importar SIA.',
          'Elija el archivo .xlsx. La pantalla muestra la estación y el periodo que dice el archivo. La carga se hace en la unidad abierta, aunque el nombre de la estación no coincida: el cruce es por documento.',
          'Cada código se descompone: una asistencia del día y, si la jornada no es de 8 horas o es feriado trabajado, las marcas de horas que la traducción indica. Si falta alguna, la fila se pone en amarillo y Importar a novedades no sigue. Dejar vacío no escribe el día. La entrada y la salida de la ficha no calculan esas horas: si faltan las dos, el día de un turno trabajado no se escribe.',
          'En esa ventana asigne una clave que ya existe, cámbiela, márquela como Dejar vacío o pulse Nueva clave. La clave nueva pide código, nombre, la columna del tareo donde suma y si cuenta presentismo.',
          'Nombre en SIA es el texto del catálogo, para reconocer el código. Puede completarlo o corregirlo. Agregar código SIA deja una equivalencia antes de tener el archivo.',
          'Guardar nomenclatura graba esas equivalencias sin escribir todavía la grilla.',
          'Importar a novedades escribe las celdas y deja Desde y Hasta en el periodo del archivo.',
          'Quien no está en el personal de esta unidad no se carga. Si el mismo documento se repite en el archivo, o hay dos fichas con ese documento, esas filas tampoco entran. Pasa con retenes que comparten un documento como 00001.',
          'Volver a importar el mismo informe actualiza las celdas de una carga SIA anterior. Si ese día ahora viene en cero, OpsFlow retira la marca SIA y el día queda libre.',
        ],
        tips: [
          'Antes de la primera carga aplique en Supabase database/migrations/create_attendance_tareo_sia_codes.sql y database/migrations/seed_attendance_tareo_sia_homologation.sql.',
          'Una falta simple de Mattermost se mantiene si SIA, ese mismo día, dice falta o una asistencia. Así se descuenta el día y no se paga de más. Si SIA dice descanso médico, una licencia u otra marca que no es asistencia, esa marca de SIA queda y la falta sin sustento no la tapa.',
        ],
      },
      {
        heading: 'Traducción de los códigos de SIA',
        body: 'SIA a veces manda en un solo código varias cosas juntas: el turno, si el día es de 8, de 10 o de 12 horas, y si además es feriado. OpsFlow no copia ese paquete. Lo descompone en las marcas con las que se tarea y se liquida. La cantidad no sale de restar la salida menos la entrada. Sale de lo que usted confirma al traducir el código, o de lo que escribe a mano en la celda. La entrada y la salida de la ficha solo dicen si la marca está completa: si faltan las dos, ese día no se escribe.',
        steps: [
          'El método es siempre el mismo. En el día queda una asistencia: mañana, tarde o noche, u otro estado como descanso o vacaciones. Si la jornada pasa de 8 horas, se añaden marcas de horas extra por lo que sobra: 2 horas si el día es de 10, 4 horas si es de 12, u otra cantidad si el código dice otra cosa. Esas marcas son las que la liquidación suma. Un turno de 8 horas no lleva marca de horas: las 8 horas son el turno.',
          'Si el código es trabajo en feriado, además de la asistencia del turno van 8 horas a HT, las horas del turno trabajadas en feriado, y las horas extra que hagan falta para llegar a 10, a 12 o a la jornada que el código diga. El turno distingue el feriado: mañana, tarde y noche no valen igual. La liquidación toma el bono de ese turno y cada hora extra en su columna, 25% o 35%, diurna o nocturna. HT queda en el tareo como horas de feriado.',
          'Las 4 horas extra de un código ya interpretado se parten en 2 al 25% y 2 al 35%. Si el turno es noche, son nocturnas. Si es mañana o tarde, son diurnas. No se mira a qué hora cruzan las 22:00. Si un caso debe partirse distinto, cámbielo en la traducción antes de importar, o en la celda con doble clic.',
          'Cuando llegue un código nuevo que agrupe turno y horas, identifíquelo en Importar SIA con el mismo método: la asistencia del turno, y las marcas de horas que digan la jornada. Hasta que no esté traducido, la importación se detiene.',
          '2302 llega de SIA como una sola marca: asistencia de turno mañana más 1 hora extra. OpsFlow la descompone en ese día: la asistencia normal de TM, y aparte 1 hora extra diurna al 25%. En la grilla se ven las dos. En el tareo, TM suma un turno mañana y la hora suma en HE diurna 25%. La liquidación toma esa hora extra.',
          'En Importar SIA cada código tiene dos casillas: Asistencia del día, y Horas del mismo día. Si el código ya trae varias horas, Horas dice Según la traducción del código. Si la marca de SIA es solo asistencia, Horas queda en Sin horas. Si es solo horas, Asistencia del día puede quedar sin asignar.',
          '7 está traducido como Cese, sin horas. No es feriado. Los días de una persona cesada quedan en esa clave.',
          '3, Falta justificada (código 03), es solo un día: se escribe como Licencia sin goce, sin horas. Si debe sumar en otra columna, cámbiela en Importar SIA antes de cargar.',
          '67 es descanso médico: se escribe como Descanso médico, sin horas. Si Mattermost tenía solo una falta ese día, sin descanso médico sustentado, queda el descanso médico de SIA.',
          'En Mattermost, un aviso de salud es falta simple mientras no tenga el estado Descanso médico. Con ese estado sí se escribe como descanso médico.',
          '113, Asistencia reten por reemplazo, se escribe como Falta cubierta por reten, con el icono de dos personas. SIA no usa esa marca como proceso de cobertura, y la liquidación real no la toma como prueba de que un retén cubrió. Si aparece, ese día se trata como falta del titular. La cobertura la decide Mattermost; si Mattermost no tiene esa falta, se mira si esa unidad tuvo un retén asignado ese día.',
          '85 es trabajo en feriado de turno mañana: asistencia TM y 8 horas en HT. No es el feriado de descanso.',
          '87 es trabajo en feriado de turno tarde: asistencia TT y 8 horas en HT.',
          '88 es trabajo en feriado de turno noche: asistencia TN y 8 horas en HT. La liquidación toma el bono del turno noche.',
          '11 es descanso: se escribe como Descanso semanal, sin horas.',
          '77 es vacaciones: se escribe como Vacaciones, sin horas.',
          '89 es un día de 12 horas en turno noche: asistencia TN, más 2 horas extra nocturnas al 25% y 2 al 35%. Sin las extras no se sabría que no es un turno de 8. La liquidación suma esas 4 horas en HE noche y el bono del turno noche.',
          '90 es un día de 12 horas en turno mañana: asistencia TM, más 2 horas extra diurnas al 25% y 2 al 35%. La liquidación suma esas 4 horas en HE día.',
          '135 es un día de 12 horas en feriado, turno mañana: asistencia TM, 8 horas en HT y 4 horas extra diurnas, 2 al 25% y 2 al 35%. La liquidación cobra las extras diurnas y el bono de un turno mañana.',
          '10, código 010 en SIA, es un día de 12 horas en feriado o descanso, turno noche: asistencia TN, 8 horas en HT y 4 horas extra nocturnas, 2 al 25% y 2 al 35%. La liquidación cobra las extras nocturnas y el bono del turno noche. No vale lo mismo que el 135.',
          '8 es Cambio de unidad. 6 es Cesado sin ingreso. 13 es Dobleteo de mañana y tarde. 12 es Dobleteo de noche. Esas quedan con su nombre para que usted arme las dos marcas, o una sola, o las deje vacías. El dobleteo de mañana y tarde son dos asistencias, y el día solo guarda una.',
          '1 es falta: se escribe como Falta, sin horas. En el Excel llega como 1.',
          'Un código 00, y el 0 del Excel, todavía no tiene marca en SIA. No se traduce y no ocupa la celda. Los ceros de la izquierda no viajan: 07 llega como 7 y 010 llega como 10.',
        ],
        tips: [
          'Dejar vacío no escribe la celda. Autocompletar vacías puede traer después la marca del Consolidado en ese día.',
          'Cambiar una equivalencia y volver a importar actualiza solo las celdas que había cargado SIA.',
        ],
      },
      {
        heading: 'Autocompletar vacías y limpiar el rango',
        body: 'Autocompletar vacías solo llena días que siguen en blanco. Toma la marcación del Consolidado, que son los archivos de asistencia ya subidos, y si hay vacaciones otorgadas pone la clave de vacaciones. No modifica una novedad ya cargada, ni a mano ni por SIA.',
        steps: [
          'Si primero importa SIA, los días con novedad quedan ocupados. Autocompletar vacías llena solo los que SIA dejó en cero.',
          'Si primero usó Autocompletar vacías y después importa SIA, un código con novedad reemplaza esa marca del Consolidado. Un día en cero no la borra: la marca del Consolidado se queda.',
          'Limpiar rango quita, entre las fechas elegidas, las marcas de asistencia que puso el Consolidado o las que se cargaron a mano como turno mañana, tarde o noche. No borra lo reportado en Mattermost ni las novedades importadas de SIA.',
          'El orden habitual es importar el informe de SIA y después pulsar Autocompletar vacías, para completar solo los días sin novedad.',
        ],
        tips: [
          'Mattermost y SIA conviven en la misma grilla. Limpiar rango no los borra.',
        ],
      },
      {
        heading: 'Staff con varias razones sociales',
        body: 'Un administrador puede marcar una unidad, como Staff Opalo, para que agrupe trabajadores de más de una empresa del grupo: Opalo Peru, Opalo Intermediación y Opalo Tercerización. El personal sigue en la misma unidad; cada ficha indica su razón social.',
        steps: [
          'Abra la unidad → General → Editar información.',
          'Active «Agrupar varias razones sociales» y guarde. Solo administrador o superadministrador ve esa opción.',
          'En Personal, filtre por empresa o seleccione trabajadores y asigne la razón social. También puede hacerlo al crear un colaborador o al expandir su ficha.',
        ],
        tips: [
          'Hay que aplicar database/migrations/add_multi_employer_unit.sql en la base de datos antes de guardar.',
          'Si el alta todavía está pendiente de envío a Opalosis, la razón social asignada se usa en ese envío.',
        ],
      },
      {
        heading: 'Pedidos al almacén y equipos del personal',
        body: 'Arriba de Logística está el pedido de esa unidad al almacén central. Un mismo pedido lleva varios productos. El almacén lo autoriza en Inventario y el stock pasa al almacén virtual de la unidad.',
        steps: [
          'Busque productos, indique cantidades y envíe el pedido. Puede vaciar la lista antes de enviar.',
          'Guardar plantilla deja ese pedido con un nombre para reutilizarlo. Repetir este pedido copia las líneas de uno ya enviado a un borrador nuevo.',
          'Mientras el pedido está Solicitado, quien lo creó puede cancelarlo.',
          'Cuando el estado es Despachado o Despacho parcial, la mercadería ya está en la unidad.',
          'Si el producto está marcado como asignable a un trabajador, en Asignar a personal de la unidad elija la persona, la cantidad y, si hace falta, la serie o la placa. Con serie se asigna de uno en uno.',
          'Quitar titular devuelve el equipo al stock libre de la unidad para asignarlo a otra persona. La cantidad no sale del inventario.',
          'La lejía y los demás consumibles no se asignan a una persona. Siguen en el almacén de la unidad hasta que se descargan en Inventario → Consumo / entregas.',
        ],
        tips: [
          'El pedido de varias unidades juntas se arma en el menú Pedidos al almacén, no dentro de esta ficha.',
          'Solo el personal activo de la unidad aparece para recibir un equipo.',
        ],
      },
      {
        heading: 'Turnos / Rostering',
        body: 'En Personal, el modo Turnos / Rostering es la planificación semanal de cada colaborador: franja (Día, Tarde, Noche, OFF), horario real y cobertura por hora. No crea vacaciones: esas se emiten en la pestaña Vacaciones y luego se ven aquí.',
        steps: [
          'Abra la unidad → Personal → Turnos / Rostering.',
          'Elija 1, 2 o 4 semanas. Las flechas mueven el periodo completo.',
          'Si tiene permiso de edición, haga clic en un recuadro de día para ciclarlo: Día → Tarde → Noche → OFF → Día.',
          'Use horario bajo el recuadro para definir entrada y salida (el color sigue siendo la franja). Si no hay un horario propio del día, el roster usa el turno asignado al trabajador, siempre que sea un turno de esa unidad.',
          'Pulse Guardar planificación. Si no guarda, los cambios se pierden al salir.',
          'Use PNG o PDF para descargar la programación visible (recomendado: 1 semana para imprimir).',
        ],
        tips: [
          'Los nombres largos se muestran completos en la columna Colaborador, también al descargar PNG o PDF.',
          'Copiar a sem. siguiente replica solo la primera semana visible hacia la siguiente. Confirme con Guardar planificación.',
          'Copiar semana no pisa un día que ya está de vacaciones por papeleta.',
          'Los turnos se crean en Unidad → General → Editar Información, en Turnos de la unidad. Al asignar personal solo aparecen esos turnos.',
        ],
      },
      {
        heading: 'Vacaciones en el roster (cobertura)',
        body: 'Las vacaciones se registran con una papeleta (o día a cuenta) en la pestaña Vacaciones. El sistema escribe esos días en la planificación como Vac. En el roster no se “crean” vacaciones: solo se indica si ese día va con reemplazo o no.',
        steps: [
          'Emita la papeleta en Unidad → Vacaciones (o en el módulo Vacaciones).',
          'Vuelva a Personal → Turnos / Rostering. Los días del goce aparecen naranja con la etiqueta Vac.',
          'Haga clic en un día Vac. Solo verá dos opciones: con cobertura o sin cobertura.',
          'Con cobertura: hay operador de reemplazo. Se muestran el horario y las horas como si el puesto estuviera cubierto; la grilla de cobertura por hora también se llena.',
          'Sin cobertura: no se envía reemplazo. El recuadro sigue en Vac y las horas quedan vacías.',
          'Si eligió con cobertura, puede ajustar el horario del reemplazo con horario.',
          'Pulse Guardar planificación.',
        ],
        tips: [
          'Una papeleta nueva entra al roster como sin cobertura hasta que usted elija lo contrario.',
          'El clic en Día/Tarde/Noche/OFF no muestra vacaciones: esas solo aparecen cuando el día ya es Vac por papeleta.',
          'Al volver de la pestaña Vacaciones a Personal, el roster recarga los turnos desde la base de datos para mostrar la papeleta.',
        ],
      },
      {
        heading: 'Plan de trabajo',
        body: 'Cada unidad tiene su propio plan: los turnos, los horarios y las actividades no son iguales en todas. El supervisor lo arma desde el celular y descarga un PDF con formato fijo.',
        steps: [
          'Abra la unidad → Plan de trabajo → Crear plan.',
          'Agregue los turnos que esa unidad usa (mañana, tarde, noche, jornada u otro) o cargue un ejemplo y cambie las horas.',
          'En cada turno agregue a las personas y, dentro de cada horario, las actividades: diaria, rutinaria, semanal o de la semana.',
          'Marque En avance mientras lo construye y pulse Guardar avance las veces que haga falta. El plan indica quién lo creó y quién hizo el último ajuste.',
          'Cuando esté listo, márquelo como Versión final y guárdelo. Después puede seguir actualizándolo.',
          'Use Cronograma para ver el día. Pulse PDF para el formato listo: una hoja por turno y el cronograma semanal.',
          'Elimine un plan, en avance o final, con el ícono de papelera si ya no corresponde.',
        ],
        tips: [
          'Puede copiar un plan para la semana siguiente y cambiar solo lo que varía.',
          'Si el puesto rota, agregue un nombre o el puesto sin ligarlo a una ficha.',
          'En cada actividad puede marcar varios responsables y varias zonas.',
        ],
      },
      {
        heading: 'Unit Book',
        body: 'El Unit Book es el folleto que se entrega a candidatos o nuevos ingresos para situarlos en la unidad: el servicio, los espacios y el equipo.',
        steps: [
          'Abra la unidad → Unit Book.',
          'Complete el objetivo del servicio, cantidad de pisos, horarios, vestimenta, acceso y un mensaje de bienvenida.',
          'Agregue fotos de la unidad (o impórtelas desde la galería de General) y secciones extra si hace falta.',
          'En Equipo, marque quién aparece en el folleto y edite funciones, experiencia, zona y un mensaje a los colegas.',
          'Pulse Descargar folleto PDF para generar el documento listo para entregar.',
        ],
        tips: [
          'La foto, el puesto, la edad y el tiempo en Opalo salen del personal de la unidad; las funciones y el mensaje se editan solo para el folleto.',
          'Tus líderes toma al coordinador y a los supervisores designados en la unidad. Si no hay ninguno, ese acápite no sale en el PDF.',
          'Si la unidad tiene coordenadas, el PDF incluye dos mapas: alrededores (5 cuadras) y contexto de 10 km. No se muestran en la pestaña.',
          'La experiencia se precarga desde la ficha complementaria si existe, y se puede reescribir para el Unit Book.',
          'El perfil cliente ve la pestaña Unit Book solo para descargar el folleto. No ve el formulario que edita operaciones.',
        ],
      },
      {
        heading: 'Papeleta y planificación: cuál manda',
        body: 'La papeleta emitida manda sobre la planificación. Aunque copie una semana anterior (Día, Tarde, Noche u OFF) encima de días con vacaciones, esos días siguen en Vac. Copiar semana no crea ni borra papeletas.',
        steps: [
          'Primero emita la papeleta; esos días quedan como Vac en la planificación.',
          'Puede copiar una semana a la siguiente para repetir turnos operativos.',
          'Si la semana destino (o un día de ella) ya tiene vacaciones programadas, ese Vac se mantiene y no se pisa.',
          'Un Vac de la semana origen no se copia a un día que no tiene papeleta.',
          'Si aparece Vac y no hay papeleta para esa fecha, ese recuadro sí se puede cambiar al turno de trabajo; al guardar queda corregido.',
          'Para quitar un Vac que sí tiene papeleta hay que anular o editar la papeleta en Vacaciones, no ciclar el recuadro ni copiar otra semana encima.',
        ],
        tips: [
          'Guardar planificación no borra un día con papeleta vigente.',
          'Si la pantalla se quedó con turnos viejos, vuelva a entrar a Personal → Turnos: se reaplican las papeletas emitidas.',
        ],
      },
      {
        heading: 'Cobertura por hora y descanso (OFF)',
        body: 'Debajo de la grilla semanal está Cobertura por hora: una fila por colaborador y un bloque por cada hora del día seleccionado (0 a 23). El color sigue la franja (Día, Tarde, Noche). Vacaciones con cobertura se pintan en esas horas como si el reemplazo estuviera operando.',
        steps: [
          'Pulse el encabezado de un día (lun, mar, etc.) para elegir qué fecha muestra la cobertura por hora.',
          'Las flechas junto a la fecha recorren día a día.',
          'Si el trabajador está en OFF, su fila no queda en blanco: aparece la leyenda Descanso a lo largo de las 24 horas.',
          'Vacaciones sin cobertura no llenan horas. Vacaciones con cobertura sí, con el horario del reemplazo.',
          'La fila En turno cuenta cuántas personas cubren cada hora (incluye vacaciones con cobertura; no incluye OFF ni vacaciones sin cobertura).',
        ],
      },
      {
        heading: 'Agrupar por turno',
        body: 'El botón Agrupar por turno ordena la grilla del roster (no cambia la vista Lista). Primero va el grupo Supervisión y después los turnos operativos.',
        steps: [
          'Pulse Agrupar por turno.',
          'Supervisión agrupa cargos de supervisor o equivalentes/superiores: supervisor, jefe, coordinador, gerente, superintendente, director (por ejemplo Jefe de turno).',
          'No entran en Supervisión cargos subordinados como auxiliar, asistente, ayudante o practicante.',
          'Luego aparecen Diurno, Tarde, Nocturno, otros turnos y Sin turno.',
          'Cada grupo tiene encabezado, cantidad de trabajadores y un subtotal de programados (Día / Tarde / Noche) y horas.',
          'Vuelva a pulsar el botón para regresar al orden de registro.',
        ],
        tips: [
          'El agrupado usa el puesto del trabajador, no el turno del día. Un supervisor diurno igual sale primero en Supervisión.',
        ],
      },
      {
        heading: 'Trasladar o intercambiar de unidad',
        body: 'Un colaborador activo puede pasar a otra unidad sin perder su expediente. Contratos, incrementos, capacitaciones, dotaciones, ficha y turnos viajan con la persona. Las zonas de la unidad anterior se limpian (son propias de cada sede). Vacaciones, tareo y constancias históricas quedan registradas en la unidad donde ocurrieron.',
        steps: [
          'En Personal, pulse el ícono de intercambio junto al trabajador (o Trasladar en la vista Trabajadores).',
          'Elija Trasladar para moverlo a otra unidad, o Intercambiar para cruzarlo con un colaborador de la unidad destino.',
          'Seleccione la unidad (y, si aplica, el trabajador con quien intercambia) y confirme.',
          'El colaborador aparece de inmediato en la nueva unidad con todo su historial.',
        ],
        tips: [
          'Un cambio de sede se hace con Trasladar. El cese cierra la relación y deja la ficha en Ver Cesados.',
        ],
      },
      {
        heading: 'Ficha complementaria del trabajador',
        body: 'Al expandir un colaborador en la pestaña Personal verá el panel Ficha complementaria. Ahí están los datos que vinieron del ATS (o que OpsFlow completó) y puede consultarlos o editarlos con autonomía.',
        steps: [
          'Abra Personal y expanda la fila del trabajador.',
          'Despliegue Ficha complementaria.',
          'Revise o edite datos personales, contacto, tallas, bancos, etc.',
          'Pulse Guardar ficha. Los cambios quedan en OpsFlow; no modifican etapas del ATS.',
        ],
        tips: [
          'La fecha de ingreso del trabajador es la del registro en la unidad, no la de la aprobación en Presentaciones ATS.',
          'Si llegó desde Presentaciones, salario, bono de movilidad, asignación familiar, jornada, régimen, turno, días y horario se precargan desde las condiciones OpsFlow; el resto (localidad, etc.) puede quedar en blanco hasta completarlos aquí.',
          'En unidades BPO también puede existir un perfil BPO adicional; la ficha complementaria es independiente.',
        ],
      },
      {
        heading: 'Información Salarial',
        body: 'Al expandir un colaborador en Personal verá el bloque Información Salarial: salario bruto mensual, condición de trabajo (movilidad), bono, asignación familiar (sí/no) y régimen laboral (General, Pyme o Mype). Son conceptos distintos: la movilidad va solo en condición de trabajo; el bono no es de movilidad. Los conceptos variables del mes se gestionan en la pestaña Variables.',
        steps: [
          'Abra la unidad → Personal y expanda la fila del trabajador.',
          'Revise salario bruto, condición de trabajo (movilidad), bono, asignación familiar y régimen laboral.',
          'Si tiene permiso, use Editar para cambiar esos datos, o Registrar Incremento para dejar historial de aumentos.',
          'Los conceptos variables (comisiones, bonos del mes) se cargan en la pestaña Variables.',
        ],
        tips: [
          'Condición de trabajo = movilidad. El bono es un monto adicional aparte; no lo registre como movilidad.',
          'El bono puede ser 0 si no aplica.',
        ],
      },
      {
        heading: 'Datos del colaborador',
        body: 'En Personal, la jornada (4, 8 o 12 horas) se ve en la fila de cada colaborador, junto al turno. Se registra al crear o editar si aún está vacía; una vez ingresada no se puede cambiar.',
        steps: [
          'Alta o Editar: si la jornada está vacía, elija 4, 8 o 12 horas y guarde.',
          'Después de guardarla aparece en la fila y queda bloqueada, igual que el teléfono.',
        ],
      },
      {
        heading: 'Alta directa de colaborador',
        body: 'Los referidos se activan en la unidad sin pasar por ATS, por eso no traen ficha complementaria. Al crearlos (Nuevo colaborador o carga masiva) OpsFlow los encola en Envío Opalosis y usted les envía el landing /ficha para que completen sus datos.',
        tips: [
          'Use DNI al dar de alta: el landing abre la ficha con ese documento.',
          'Mientras el ítem siga pendiente, lo que el trabajador guarde en /ficha (o usted en Ficha complementaria) actualiza la cola. Si ya se envió a Opalosis, no se pisa.',
          'El alta queda en la unidad aunque falle el encolado; use «Sincronizar cola» en Envío Opalosis.',
        ],
      },
      {
        heading: 'Consejos',
        body: 'Use el botón de volver para regresar al listado de unidades sin perder el contexto del menú.',
        tips: [
          'Los permisos por pestaña (ver/editar) se configuran en Configuración → Permisos.',
        ],
      },
    ],
  },
  {
    id: 'reports',
    title: 'Informes',
    navLabel: 'Informes',
    summary: 'Reportes y analítica agregada a partir de las unidades y su operación.',
    sections: [
      {
        heading: 'Cómo usarlo',
        steps: [
          'Seleccione el tipo de informe o periodo que necesita.',
          'Filtre por unidad o cliente si la vista lo permite.',
          'Exporte o revise los gráficos según la opción disponible.',
        ],
      },
    ],
  },
  {
    id: 'operations-dashboard',
    title: 'Dashboard Operaciones',
    navLabel: 'Dashboard Operaciones',
    summary: 'Indicadores orientados al equipo de operaciones y supervisión.',
    sections: [
      {
        heading: 'Para qué sirve',
        body: 'Complementa el Dashboard principal con métricas y seguimiento específicos del área de operaciones.',
      },
      {
        heading: 'Cómo usarlo',
        steps: [
          'Revise los indicadores del periodo mostrado.',
          'Use los filtros o selectores de usuario/contexto si aparecen en pantalla.',
        ],
      },
    ],
  },
  {
    id: 'retenes',
    title: 'Retenes',
    navLabel: 'Retenes',
    summary:
      'Gestión del personal de retén: disponibilidad, asignación semanal a unidades y reportes.',
    sections: [
      {
        heading: 'Vistas',
        steps: [
          'Semanal: calendario de asignaciones de la semana (navegue con las flechas).',
          'Retenes: alta/edición del personal de retén (datos, foto, estado).',
          'Reportes: consolidado mensual por retén o por unidad, con exportación a Excel.',
        ],
      },
      {
        heading: 'Cómo asignar un retén',
        steps: [
          'Abra la vista Semanal o cree una asignación nueva.',
          'Elija retén, unidad, fecha, horario y tipo (planificada o inmediata).',
          'Indique el motivo y guarde.',
          'Genere constancias o exportes cuando lo necesite desde las acciones disponibles.',
        ],
        tips: [
          'Mantenga actualizado el estado del retén (disponible / no disponible) para evitar asignaciones incorrectas.',
          'La asignación pide unidad y fecha. En la liquidación real, esos retenes cubren faltas solo cuando Mattermost no tiene esa falta de esa persona y ese día. Cada retén de esa unidad y esa fecha puede cubrir una falta. La línea de la liquidación dice Coberturas por retenes y no nombra al trabajador.',
        ],
      },
      {
        heading: 'Reportes',
        body: 'La pestaña Reportes permite generar dos tipos de consolidados mensuales:',
        steps: [
          'Por Retén: muestra cada retén con sus asignaciones totales, horas trabajadas y unidades cubiertas en el mes. El Excel incluye: Retén, DNI, Teléfono, Total Asignaciones, Total Horas, Unidades Cubiertas y Detalle de Asignaciones.',
          'Por Unidad: seleccione una unidad para ver cuántas coberturas de retenes tuvo, qué retenes la cubrieron y cuántas veces cada uno. El Excel incluye: Retén, DNI, Teléfono, Total Coberturas, Total Horas, Detalle Fechas, más una fila de totales al final.',
        ],
        tips: [
          'Use el reporte Por Unidad para analizar qué unidades requieren más cobertura de retenes.',
          'Los reportes respetan el mes y año seleccionados en los filtros.',
          'El archivo Excel se descarga directamente al dispositivo; en tablets revise la carpeta Descargas.',
        ],
      },
    ],
  },
  {
    id: 'headcount',
    title: 'Headcount',
    navLabel: 'Headcount',
    summary: 'Control de puestos y cobertura de personal por unidad.',
    sections: [
      {
        heading: 'Para qué sirve',
        body: 'Compara lo requerido versus lo cubierto en cada unidad para detectar faltantes o sobrecupaciones.',
      },
      {
        heading: 'Cómo usarlo',
        steps: [
          'Revise la matriz o listado de puestos por unidad.',
          'Actualice asignaciones si tiene permiso de edición.',
          'Use esta vista junto con Unidades → Personal para completar altas.',
        ],
      },
    ],
  },
  {
    id: 'vacations',
    title: 'Vacaciones',
    navLabel: 'Vacaciones',
    summary:
      'Control de vacaciones, papeletas, calendario, autorizaciones y cómo el goce se refleja en el roster de la unidad.',
    sections: [
      {
        heading: 'Para qué sirve',
        body: 'Centraliza el goce vacacional: saldos, papeletas, días a cuenta, calendario y el flujo de autorización. Si usted es autorizador, verá un aviso cuando haya solicitudes pendientes. Desde cada unidad también está la pestaña Vacaciones.',
      },
      {
        heading: 'Cómo usarlo',
        body: 'El módulo Vacaciones (menú lateral) y la pestaña Vacaciones de la unidad usan las mismas reglas. En la unidad el panel queda fijado a esa sede.',
        steps: [
          'Revise saldos, calendario o listados de papeletas y días a cuenta.',
          'Para dar goce, emita una papeleta (directa o acumulando días a cuenta). Puede registrar histórico, adelantos y cualquier tramo de fechas.',
          'El sistema muestra buenas prácticas 15+15 y avisa si hay adelanto; eso no impide guardar.',
          'Anular vacaciones ya emitidas sigue el flujo de Autorizaciones cuando corresponde.',
        ],
        tips: [
          'También puede gestionar vacaciones desde el detalle de cada unidad (pestaña Vacaciones).',
          'Los usuarios CLIENT ven en la unidad solo Saldos y Control y Calendario, en modo consulta.',
          'Documente adelantos y casos especiales en observaciones o justificación (opcional).',
        ],
      },
      {
        heading: 'Papeleta y rostering',
        body: 'Al emitir o editar una papeleta, OpsFlow marca en la planificación de turnos todos los días del periodo como Vacaciones. Eso es lo que luego se ve naranja en Personal → Turnos / Rostering.',
        steps: [
          'Emita la papeleta con fechas de salida y término (o días laborales solicitados).',
          'El sistema escribe cada día del tramo en el roster como Vac, al inicio sin cobertura (0 horas).',
          'Vaya a Personal → Turnos / Rostering y ubique esas fechas. Debe ver Vac.',
          'En cada día Vac, un clic abre solo: con cobertura (hay reemplazo; se muestran horas) o sin cobertura (no hay reemplazo; horas vacías).',
          'Guarde la planificación después de elegir la cobertura.',
        ],
        tips: [
          'Anular la papeleta revierte esos días del roster a OFF.',
          'No recorra Día/Tarde/Noche para “poner vacaciones”: eso no crea papeleta ni descuenta saldo.',
          'Si el roster no muestra el Vac, vuelva a entrar a Personal → Turnos. Al abrir, OpsFlow reaplica las papeletas emitidas. Copiar una semana anterior o guardar la planificación no pisa un día con papeleta vigente.',
        ],
      },
      {
        heading: 'Cobertura del puesto en vacaciones',
        body: 'Con cobertura significa que hay operador de reemplazo para ese día: en la grilla de horas el puesto se ve cubierto. Sin cobertura significa que no se envía reemplazo: las horas quedan vacías. Es una marca operativa del roster; no cambia el saldo ni el texto legal de la papeleta.',
        steps: [
          'Solo aplica cuando el día ya es Vac por papeleta.',
          'Con cobertura usa el horario habitual del trabajador (o el que usted ajuste con horario).',
          'Esas horas entran en el total semanal y en Cobertura por hora / En turno.',
          'Sin cobertura no suma horas ni llena la grilla horaria.',
        ],
      },
      {
        heading: 'Buenas prácticas de goce (informativas)',
        body: 'El récord se calcula sobre el año comercial (días de servicio / 360 × 30). Como guía: el primer bloque de 15 días es fraccionable; el segundo de 15 se goza en múltiplos de 7, en bloque de 15 o en un goce continuo de 30 días. OpsFlow no bloquea el registro: puede cargar histórico, adelantar días aún no ganados y emitir cualquier papeleta. El saldo puede quedar negativo; eso queda marcado como adelanto.',
        tips: [
          'Una papeleta del 01.09 al 30.09 (30 días calendario) se puede emitir aunque el saldo aún no llegue a 30: se registra como adelanto.',
          'Los avisos de buena práctica aparecen en el resumen del goce; no impiden emitir.',
          'Los descansos semanales intercalados pueden entrar en el periodo de la papeleta según el descanso inferido del roster.',
          'Los días a cuenta se pueden acumular después en una papeleta.',
        ],
      },
    ],
  },
  {
    id: 'workers-management',
    title: 'Trabajadores',
    navLabel: 'Trabajadores',
    summary: 'Gestión transversal del personal operativo más allá de una sola unidad.',
    sections: [
      {
        heading: 'Cómo usarlo',
        steps: [
          'Busque trabajadores por nombre o documento.',
          'Revise su estado y unidades asociadas.',
          'Use las acciones de edición según su permiso.',
          'Trasladar o intercambiar mueve al colaborador a otra unidad con su historial (contratos, incrementos, capacitaciones, dotaciones).',
          'En Renovación de contratos filtre por vencimiento, cliente o unidad, seleccione el lote y aplique fechas, sueldo o condición de una vez.',
        ],
      },
      {
        heading: 'Renovación de contratos',
        body: 'La pestaña muestra el personal activo de todas las unidades, con el fin de contrato, el sueldo y la condición de trabajo. Sirve para renovar o ajustar condiciones sin abrir cada ficha.',
        steps: [
          'Use las tarjetas de vencimiento o los filtros de cliente y unidad para armar el lote.',
          'Renovar contrato crea el siguiente número, deja el anterior como renovado y actualiza la ficha. El inicio de la relación laboral se conserva.',
          'Cambiar condiciones vigentes ajusta el fin, el sueldo o la condición del contrato activo.',
          'Revise el ejemplo y la confirmación antes de aplicar. Quienes no tengan datos suficientes quedan fuera del lote.',
        ],
      },
      {
        heading: 'Ficha complementaria',
        body: 'Los datos de ficha (personales, contacto, familiares, educación, bancos, etc.) se consultan y editan principalmente desde el detalle de la Unidad → Personal → expandir trabajador → Ficha complementaria.',
        tips: [
          'Si el trabajador llegó desde Presentaciones ATS, la ficha viene precargada del handoff; OpsFlow puede completar o corregir datos después.',
        ],
      },
    ],
  },
  {
    id: 'ats-reception',
    title: 'Recepción ATS (archivo)',
    navLabel: 'Recepción ATS',
    summary:
      'Proceso antiguo de handoff ATS. Hoy es solo consulta histórica; el flujo activo es Presentaciones ATS.',
    sections: [
      {
        heading: 'Estado actual',
        body: 'Recepción ATS quedó deshabilitada como proceso operativo. Se mantiene para consultar paquetes antiguos ya procesados. Los nuevos envíos de candidatos a entrevista llegan a Presentaciones ATS.',
      },
      {
        heading: 'Qué hacer en su lugar',
        steps: [
          'Use Presentaciones ATS para pendientes, aprobación, rechazo y edición de ficha.',
          'Si el candidato aprobado inicia labores, regístrelo en una unidad (fecha de ingreso).',
          'Luego gestione el alta RRHH en Envío Opalosis.',
        ],
        tips: [
          'El contador del menú de Recepción ATS, si aparece, corresponde a pendientes legacy; no es el flujo de entrevista actual.',
        ],
      },
    ],
  },
  {
    id: 'ats-presentations',
    title: 'Presentaciones ATS',
    navLabel: 'Presentaciones ATS',
    summary:
      'Bandeja activa de candidatos enviados a entrevista desde el ATS: revisar ficha, aprobar, rechazar o archivar sin ingreso.',
    sections: [
      {
        heading: 'Para qué sirve',
        body: 'El área usuaria trabaja solo en OpsFlow. Al presentar a entrevista, el ATS envía el candidato con su ficha complementaria. Aquí se decide el resultado de la presentación sin modificar etapas del proceso de selección en el ATS.',
      },
      {
        heading: 'Filtros de la bandeja',
        steps: [
          'Pendientes: por revisar o en revisión.',
          'Aprobados: aprobados (aún sin unidad) y ya registrados en unidad.',
          'Rechazados: rechazados en entrevista (con motivo).',
          'Archivados: aprobados que nunca iniciaron labores (sin contrato / sin ingreso).',
          'Todos: vista completa.',
        ],
      },
      {
        heading: 'Cómo revisar y editar la ficha',
        steps: [
          'Abra el candidato desde la lista (la vista está pensada también para móvil).',
          'Revise Identidad ATS y Datos del proceso (secciones colapsables).',
          'En Ficha complementaria edite lo que falte o corrija datos.',
          'Pulse Guardar avances. Puede guardar varias veces antes de decidir.',
        ],
        tips: [
          'Si el ATS envió poca ficha, OpsFlow completa lo posible desde identidad y campos del proceso; el resto se edita aquí.',
          'También puede enviar al trabajador el link público /ficha para que complete la ficha con su DNI o pasaporte (hasta 3 aperturas, sin login).',
        ],
      },
      {
        heading: 'Landing público de ficha (sin login)',
        body: 'Cualquier persona puede abrir https://<tu-dominio>/ficha, ingresar su DNI, CE o pasaporte y completar la ficha complementaria. No requiere cuenta en OpsFlow.',
        steps: [
          'Copie el link con el botón “Link ficha pública” en esta bandeja y envíelo al trabajador.',
          'El trabajador ingresa su DNI, CE o pasaporte (puede incluir letras) y completa el formulario.',
          'Cada documento puede abrir la ficha hasta 3 veces. Al agotar las aperturas, la ficha queda bloqueada (solo lectura).',
          'Lo guardado se replica en la presentación ATS y, si ya es colaborador, en su ficha de personal.',
        ],
        tips: [
          'Una recarga o un nuevo ingreso de documento cuenta como otra apertura. La sesión actual (unas 12 horas) no consume un cupo extra al guardar.',
        ],
      },
      {
        heading: 'Condiciones OpsFlow (salario y horario)',
        body: 'Antes de registrar en unidad, el equipo interno define salario mensual, bono de movilidad, asignación familiar (sí/no), jornada (4, 8 o 12 horas), régimen (General, Pyme, Mype), días de trabajo, hora de entrada/salida y turno (Diurno, Tarde o Nocturno).',
        steps: [
          'Complete la sección Condiciones OpsFlow en la ficha del candidato (puede hacerlo antes o después de aprobar).',
          'Pulse Guardar condiciones.',
          'Al Registrar en unidad, esos datos precargan Personal. Lo que no venga en el paquete queda en blanco para completar después en la unidad.',
        ],
        tips: [
          'No se puede registrar en unidad si faltan salario, bono de movilidad, asignación familiar, jornada (4, 8 o 12 horas), régimen, días, horario o turno. El bono puede ser 0 si no aplica.',
        ],
      },
      {
        heading: 'Aprobar o rechazar',
        steps: [
          'Aprobar: deja al candidato listo para un posible ingreso; aún no es trabajador de OpsFlow.',
          'Rechazar: exige motivo. Cierra la presentación.',
          'Al aprobar/rechazar se registra un evento interno hacia el ATS (callback/outbox); no cambia etapas del proceso ATS.',
        ],
        tips: [
          'Aprobar no encola Opalosis ni crea colaborador. Eso solo ocurre al Registrar en unidad.',
        ],
      },
      {
        heading: 'Registrar en unidad vs archivar sin ingreso',
        body: 'La aprobación no significa que el candidato inicie labores. La fecha de ingreso es cuando se registra en una unidad.',
        steps: [
          'Registrar en unidad: crea el colaborador con datos del paquete + condiciones OpsFlow, fija el ingreso operativo y encola el envío a Opalosis.',
          'Archivar sin ingreso: use cuando el aprobado no iniciará labores (no se presentó, no aceptó condiciones, cliente canceló, etc.). Requiere motivo.',
          'Archivado sin ingreso es distinto de un cese: nunca trabajó ni tuvo contrato en OpsFlow.',
        ],
      },
    ],
  },
  {
    id: 'hr-opalosis',
    title: 'Envío Opalosis (RRHH)',
    navLabel: 'Envío Opalosis',
    summary:
      'Cola de envío de ingresos a Opalosis. Se llena al registrar un candidato de Presentaciones en una unidad o al crear un colaborador directo en OpsFlow.',
    sections: [
      {
        heading: 'Para qué sirve',
        body: 'Opalosis gestiona el ingreso/contratación en RRHH. La cola se llena al registrar un candidato de Presentaciones en una unidad, o al crear un referido/alta directa en Personal. Esos últimos no traen ficha ATS: completan datos en /ficha y, si el ítem sigue pendiente, la cola se actualiza sola.',
      },
      {
        heading: 'Cómo usarlo',
        steps: [
          'Confirme que el trabajador ya está en una unidad (Presentaciones ATS o alta directa en Personal).',
          'Revise la cola de ítems pendientes o con error.',
          'Edite datos si el ítem lo permite antes de enviar o reenviar.',
          'Confirme el envío y verifique el estado resultante.',
        ],
        tips: [
          'Si un envío falla, corrija el dato indicado y reintente; no duplique el ingreso manualmente sin revisar el estado.',
          'Candidatos solo aprobados (sin unidad) o archivados sin ingreso no deben aparecer aquí.',
          '«Sincronizar cola» recupera presentaciones y altas directas de los últimos 7 días que no hayan quedado encoladas.',
          'Antes de enviar, OpsFlow refresca la ficha viva (landing o edición en unidad). Un paquete ya enviado no se modifica.',
          'La empresa empleadora puede ser del grupo (Opalo Peru, Opalo Intermediación u Opalo Tercerización) o una empresa cliente administrada, como Elaia o ITC. Esas se marcan en Configuración → Clientes. La razón social y el RUC viajan a Opalosis, y el mismo registro se envía a Know+.',
        ],
      },
    ],
  },
  {
    id: 'archive',
    title: 'Archivo',
    navLabel: 'Archivo',
    summary: 'Histórico de personal cesado o archivado que sí llegó a ser colaborador de una unidad.',
    sections: [
      {
        heading: 'Cómo usarlo',
        steps: [
          'Busque por nombre o documento.',
          'Abra el registro para ver el historial asociado.',
          'Use «Exportar Excel» para descargar la tabla visible: si hay un filtro de búsqueda, solo se exportan esos resultados; si no, se exporta toda la lista en pantalla.',
          'Esta pantalla guarda fichas que ya estaban archivadas. Un cese nuevo no entra aquí: queda en la unidad, en Ver Cesados.',
          'Al editar un cese se mantiene el motivo de la lista y, aparte, el detalle libre. En Renuncia voluntaria y en Otro el detalle es obligatorio. Ambos aparecen en esta tabla y en el Excel.',
          'Recuperar devuelve la misma ficha a una unidad, como estaba antes del cese. Quita el cese de esa ficha y no envía un contrato nuevo a Opalosis.',
          'Recontratar abre otra relación laboral, en otra unidad o en la misma si cambia el régimen o las condiciones. Se pueden ajustar puesto, fechas, salario, beneficios y jornada. El cese o archivo anterior permanece en esta lista.',
          'La ficha nueva entra a Envío Opalosis para que generen un contrato distinto. Activos y tareo de la relación anterior no se mueven.',
        ],
        tips: [
          'Candidatos de Presentaciones ATS “Archivados (sin ingreso)” no son lo mismo: nunca fueron trabajadores. Consúltelos en Presentaciones ATS → Archivados.',
          'Un cambio de sede de alguien que sigue activo se hace con Trasladar, no con cese ni con recontratación.',
        ],
      },
    ],
  },
  {
    id: 'night-supervision',
    title: 'Supervisión Nocturna',
    navLabel: 'Supervisión Nocturna',
    summary: 'Registro y seguimiento de supervisiones en turno noche.',
    sections: [
      {
        heading: 'Cómo usarlo',
        steps: [
          'Seleccione la unidad y el turno/fecha.',
          'Registre hallazgos, visitas o incidencias.',
          'Guarde y revise el historial de supervisiones previas.',
        ],
      },
    ],
  },
  {
    id: 'supervision-planning',
    title: 'Supervisión de campo',
    navLabel: 'Supervisión',
    summary:
      'Asignación de unidades, patrón de días de supervisión, programación real del mes y ejecución con evidencia.',
    sections: [
      {
        heading: 'Asignación',
        body: 'Un solo cuadro: supervisor, categoría, frecuencia y días de supervisión (L–D, el patrón de la unidad). A la derecha, cada fecha real del mes para programar las visitas. La T o el punto punteado indica lo que pide el patrón; la X es la visita realmente programada.',
      },
      {
        heading: 'Rutas y ejecución',
        body: 'Rutas ordena las visitas ya programadas de un día y las traza por calles. Ejecución es la vista de campo: el supervisor registra llegada con foto. En celular, Ejecución usa tarjetas y botones grandes; el mapa se abre al pedirlo.',
      },
    ],
  },
  {
    id: 'settings',
    title: 'Configuración',
    navLabel: 'Configuración',
    summary:
      'Administración del sistema: permisos, usuarios, clientes, branding, integraciones y puestos.',
    sections: [
      {
        heading: 'Secciones',
        steps: [
          'Permisos: qué puede ver/editar cada rol por módulo.',
          'Branding: logo y apariencia (Powered By).',
          'Usuarios: altas, roles y unidades visibles para CLIENT.',
          'Personal de gestión: staff de supervisión/gestión.',
          'Clientes: razón social, RUC y representantes. «Empresa administrada» marca a Elaia, ITC y las demás empresas cliente cuya planilla se registra fuera del grupo Opalo. «Mostrar historial completo en Supervisión» hace que las unidades de ese cliente vean todos los eventos de la bitácora, no solo los últimos 30 días.',
          'Integraciones: APIs (inventario, Gemini, etc.).',
          'Puestos: catálogo de posiciones para headcount.',
        ],
        tips: [
          'Solo roles con permiso SETTINGS acceden a este módulo.',
          'Cambios de permisos afectan de inmediato la navegación del menú.',
          'El rol Almacén Admin se crea en Usuarios. Si el sistema rechaza ese rol, ejecute migrations/MIGRATION_INVENTORY_LOGISTICS.sql en Supabase.',
          'El rol Comercial se crea en Usuarios y entra solo al Cotizador. Si el sistema rechaza ese rol, ejecute migrations/MIGRATION_COMMERCIAL_ROLE.sql en Supabase.',
        ],
      },
    ],
  },
  {
    id: 'assets-catalog',
    title: 'Catálogo de Activos',
    navLabel: 'Catálogo',
    summary: 'Catálogo estándar de activos/equipos usados en logística de unidades.',
    sections: [
      {
        heading: 'Cómo usarlo',
        steps: [
          'Consulte o edite ítems del catálogo según su permiso.',
          'Los activos del catálogo alimentan la pestaña Logística de las unidades de Operaciones.',
        ],
      },
    ],
  },
  {
    id: 'audit-logs',
    title: 'Auditoría',
    navLabel: 'Auditoría',
    summary: 'Registro de acciones relevantes del sistema (solo administradores).',
    sections: [
      {
        heading: 'Cómo usarlo',
        steps: [
          'Filtre por fecha, usuario o tipo de evento si la vista lo permite.',
          'Use esta bitácora para investigar cambios o accesos.',
        ],
      },
    ],
  },
  {
    id: 'warehouse-orders',
    title: 'Pedidos al almacén',
    navLabel: 'Pedidos al almacén',
    summary:
      'Pantalla de operaciones para armar el pedido general del mes hacia el almacén, sin necesidad de entrar a Inventario.',
    sections: [
      {
        heading: 'Quién la usa',
        body: 'La ve quien no es cliente y tiene permiso de ver Logística. Puede usarla aunque no tenga acceso a la sección Inventario. El almacén no despacha aquí: recibe y autoriza el pedido en Inventario → Pedidos.',
      },
      {
        heading: 'Pedido general del mes',
        body: 'Junta en un solo documento los pedidos que cada unidad ya envió y, si hace falta, agrega ítems nuevos. El código queda como MES-AAAAMM-####.',
        steps: [
          'Elija el mes y un título. Puede guardar borrador y volver a abrirlo.',
          'Marque los pedidos anteriores de las unidades que entran en este mes. El filtro «solo este mes» acota la lista. El mismo producto de varias unidades se suma.',
          'Agregue ítems puntuales. Si elige una unidad, esa línea se convierte en un pedido real de esa unidad para que el almacén pueda despacharla. Si no elige unidad, queda como línea general del consolidado.',
          'Confirme el pedido. Un segundo guardado actualiza el mismo documento y no duplica los pedidos puntuales ya creados.',
        ],
        tips: [
          'El pedido de una sola unidad se hace en la ficha de la unidad, pestaña Logística, no en esta pantalla.',
          'Las plantillas y la opción Repetir este pedido también viven en la logística de cada unidad.',
        ],
      },
    ],
  },
  {
    id: 'inventory',
    title: 'Inventario',
    navLabel: 'Inventario',
    summary:
      'Stock por almacén y por empresa compradora, pedidos de las unidades, asignación de equipos al personal y descarga de consumibles. Usa la misma sesión de OpsFlow.',
    sections: [
      {
        heading: 'Para qué sirve',
        body: 'El almacén central recibe lo comprado por una o varias empresas. Al despachar un pedido, ese stock pasa al almacén virtual de la unidad. Los equipos de uso personal quedan a nombre de un trabajador. Los consumibles se descargan cuando se acaban. Un traslado no es un consumo: la cantidad sigue existiendo, solo cambia de almacén.',
      },
      {
        heading: 'Dos clases de producto',
        body: 'Al crear o editar un producto se decide si va a un trabajador o si es de consumo.',
        steps: [
          'Asignable a un trabajador: laptops, monitores, herramientas y bienes de uso personal. Después del despacho, la unidad indica el titular. El stock sigue en el almacén de la unidad.',
          'Consumible: lejía, insumos, uniformes que se gastan. No se marca esa casilla. La cantidad vive en el almacén de la unidad hasta la descarga.',
        ],
      },
      {
        heading: 'Empresa que compró y cuadre',
        body: 'Cada ingreso indica qué empresa adquirió el bien. Esa empresa viaja en el traslado a la unidad y en la descarga, para poder cuadrar el almacén por comprador.',
        steps: [
          'En Ajustes de inventario registre las empresas (perfiles).',
          'En una Entrada, o al recibir una orden de compra, elija la empresa emisora. Si ya hay empresas cargadas, el ingreso no se guarda sin empresa.',
          'Al despachar o transferir, elija el lote de esa empresa. El stock antiguo, cargado antes de esta función, aparece como «Sin empresa (stock anterior)» y puede salir sin empresa solo por esa cantidad.',
          'Cuadre empresas lista cantidad y valor (cantidad por precio) por empresa, con filtro para el stock sin empresa.',
        ],
        tips: [
          'El sistema no reparte solo el stock histórico entre empresas. Ese saldo queda sin empresa hasta que se ajuste.',
        ],
      },
      {
        heading: 'Resumen',
        body: 'Totales de productos, almacenes, stock bajo, agotados y cantidades descargadas en el mes. El listado indica si el almacén es Central o de Unidad.',
        steps: [
          'Revise las alertas de stock bajo o agotado.',
          'Si tiene permiso, genere una orden de compra sugerida con los productos en alerta.',
        ],
      },
      {
        heading: 'Productos',
        body: 'Catálogo con SKU único, categoría, precio, umbral e imágenes. El stock de la fila suma todos los almacenes. La marca «Asignable a un trabajador» se ve bajo el SKU.',
        steps: [
          'Añadir o editar: nombre, SKU, categoría, precio, umbral, descripción, imágenes y la casilla de asignación a trabajador.',
          'El SKU no se repite, ni cambiando mayúsculas. Si ya existe, el formulario no se cierra y explica que hay que editar el producto existente.',
          'Importar CSV: nombre, sku, categoría, precio, umbral y descripción. Esos productos entran como consumibles; edítelos si deben asignarse a un trabajador.',
          'Ajustar stock, Transferir y Transferencia múltiple mueven cantidad sin borrarla del inventario.',
          'La flecha naranja descarga el producto (sale del inventario). No la use para un equipo que debe quedar a nombre de alguien.',
          'El botón rojo elimina un producto mal registrado. Pide confirmación y avisa si todavía tiene stock. Si el producto está en un pedido, plantilla u otro registro, no se borra y se muestra el motivo.',
        ],
        tips: [
          'El umbral alimenta las alertas del resumen y la orden de compra sugerida.',
          'Ajuste corrige un conteo. El consumo de un insumo va en Consumo / entregas.',
        ],
      },
      {
        heading: 'Pedidos de las unidades',
        body: 'Inventario → Pedidos es la bandeja del almacén. Las unidades envían desde su logística y el pedido del mes llega desde el menú Pedidos al almacén. El almacén autoriza, rechaza o despacha.',
        steps: [
          'Filtre por estado: Solicitado, Despachado, Despacho parcial, Rechazado o Cancelado.',
          'Autorizar y despachar: elija el almacén central de origen, la cantidad de cada línea y la empresa del lote. El central baja y el almacén de la unidad sube. Si la unidad no tenía almacén, se crea uno.',
          'Si despacha menos de lo pedido, o no todas las líneas, el estado queda en Despacho parcial.',
          'Rechazar deja el pedido cerrado sin mover stock. Cancelar lo puede hacer también quien lo pidió, mientras siga Solicitado.',
          'En cada línea se ve si el producto se asigna a un trabajador y, cuando ya tiene titular, el nombre y la serie.',
          'Consolidados del mes, visible para el almacén, muestra los pedidos generales que armó operaciones. El despacho sigue siendo por cada pedido de unidad.',
        ],
        tips: [
          'Almacén Admin, ADMIN y SUPER_ADMIN despachan. Operaciones arma el pedido, no lo autoriza desde esta bandeja.',
        ],
      },
      {
        heading: 'Asignaciones a personal',
        body: 'Inventario → Asignaciones es la trazabilidad del almacén: qué equipo, de qué pedido, en qué unidad y a nombre de quién. La unidad asigna en su logística; aquí se consulta y, con permiso de edición, se puede corregir el titular.',
        steps: [
          'Filtre por unidad. Pendiente de asignar lista lo despachado que aún no tiene trabajador.',
          'Al elegir una unidad puede asignar desde aquí: trabajador activo, cantidad y serie opcional.',
          'Quitar titular marca la asignación como devuelta. El equipo sigue en el almacén de la unidad y puede asignarse de nuevo.',
          'En Movimientos queda un ajuste de cantidad cero con el nombre del trabajador y el código del pedido. El stock no cambia.',
        ],
      },
      {
        heading: 'Consumibles en las unidades',
        body: 'Lo que se acaba (lejía, insumos, material de aseo) se controla por el almacén de cada unidad. Lo habitual, cuando hay muchas sedes, es pedir una cantidad fija al mes y descargar el saldo al pedir el mes siguiente, en lugar de anotar cada uso.',
        steps: [
          'Deje el producto sin la marca de asignación a trabajador y guarde una plantilla en la logística de la unidad (por ejemplo, litros de lejía del mes).',
          'El despacho deja esa cantidad en el almacén de la unidad. Ese número es el stock disponible de la sede.',
          'El mes siguiente, antes de repetir el pedido, entre a Consumo / entregas, elija el almacén de la unidad y el motivo Uso interno / consumo en servicio.',
          'Si no sobró nada, descargue toda la cantidad del mes anterior. Si sobró, anote solo lo gastado (lo que había menos lo que queda). El saldo que no descargue sigue como stock de la unidad.',
          'Repita el pedido o inclúyalo en el pedido del mes. El nuevo despacho vuelve a subir el stock de la sede.',
          'Merma, pérdida o baja usan el mismo formulario, con su motivo. No use Ajustar stock → Salida para esto: se pierde el motivo.',
        ],
        tips: [
          'El central solo baja al despachar. El consumo baja el almacén de la unidad.',
          'Cuadre empresas y Movimientos muestran ese consumo con la empresa que había comprado el lote, si se eligió al descargar.',
        ],
      },
      {
        heading: 'Almacenes',
        body: 'Hay dos tipos. Central: depósito propio. Unidad (virtual): stock ya enviado a una sede de OpsFlow, listo para entregar o consumir. El almacén de unidad se vincula a una unidad para sugerir trabajadores al entregar.',
        steps: [
          'Añadir almacén: elija tipo Central o Unidad (virtual). En Unidad, seleccione la unidad OpsFlow; el nombre se propone como «Unidad: …».',
          'Crear almacenes de N unidades: genera de una vez los que aún no existen.',
        ],
        tips: [
          'Los almacenes creados antes de la migración de consumo quedan como Central. Cree (o recree) los de unidad y transfiera el stock de campo.',
          'Un almacén de unidad no es un depósito físico aparte: es una ubicación lógica del mismo inventario.',
        ],
      },
      {
        heading: 'Consumo / entregas (descarga)',
        body: 'Es la salida definitiva. El stock baja en el almacén elegido y queda un movimiento ENTREGA o CONSUMO con motivo, cantidad y destinatario. No es un traslado.',
        steps: [
          'Elija el almacén de origen (de unidad si el material ya está en campo; central si ocurre en sede).',
          'Motivo: Entrega a personal, Uso interno / consumo en servicio, Merma / pérdida o Baja / descarte.',
          'Si es entrega a personal, indique el destinatario. En almacén de unidad se sugieren los trabajadores de esa sede; en central hay que escribir el nombre.',
          'Agregue uno o más productos con stock en ese almacén y la cantidad a descargar.',
          'Confirme Descargar stock. El ítem deja de existir en inventario.',
        ],
        tips: [
          'Para lejía e insumos de muchas unidades, descargue aquí el saldo del mes anterior y luego repita el pedido. El detalle está en Consumibles en las unidades.',
          'Un equipo asignable a un trabajador no se descarga por esta pantalla: se asigna el titular y el stock permanece en la unidad.',
          'Si no hay stock en el almacén de unidad, primero hay que despachar el pedido o transferir desde el central.',
        ],
      },
      {
        heading: 'Proveedores, órdenes de compra y calendario',
        body: 'Las compras ingresan stock al almacén de destino de la OC. El calendario agenda compras futuras; no mueve stock por sí solo.',
        steps: [
          'Proveedores: RUC, contacto y datos fiscales para las OC.',
          'Órdenes de compra: borrador → Emitida → Recibida (el stock sube en el almacén destino) o Cancelada.',
          'Al crear la OC elija empresa emisora, proveedor, almacén destino (normalmente el central) y líneas de producto.',
          'Calendario: programe títulos, fechas, proveedor e ítems previstos.',
        ],
        tips: [
          'Solo al marcar una OC emitida como Recibida se incrementa el inventario, y lo hace a nombre de la empresa emisora elegida.',
          'El prefijo y correlativo de OC se configuran en Ajustes.',
        ],
      },
      {
        heading: 'Movimientos y documentos',
        body: 'Bitácora de entradas, salidas, ajustes, creaciones, transferencias, entregas y consumos. Cada fila puede mostrar la empresa compradora. Asignar un equipo a un trabajador deja un ajuste de cantidad cero, con el pedido y el nombre, sin cambiar el stock. Las transferencias múltiples y descargas múltiples se agrupan. Desde cada fila puede generar constancia (C); en traslados también guía de despacho (D) y guía de remisión simulada (G).',
        tips: [
          'ENTREGA y CONSUMO restan stock. ENTRADA y recepción de OC lo suman. Una transferencia es SALIDA en origen y ENTRADA en destino.',
          'La guía de remisión (GRE) es una simulación: no se envía a SUNAT.',
        ],
      },
      {
        heading: 'Accesos, ajustes y permisos',
        body: 'ADMIN, SUPER_ADMIN y Almacén Admin ven todos los almacenes, el cuadre por empresa y autorizan pedidos. Operaciones pide desde la logística de cada unidad y arma el mes en Pedidos al almacén. CLIENT no entra a Inventario ni a Pedidos al almacén.',
        steps: [
          'Accesos: asigne almacenes a usuarios operativos (solo administradores).',
          'Ajustes: empresas compradoras, prefijo de OC, umbral por defecto y colores de alerta (en stock / bajo / agotado).',
          'El rol Almacén Admin se asigna en Configuración → Usuarios. En Permisos tiene Inventario en ver y editar, y Logística solo en consulta.',
        ],
        tips: [
          'Ejecute en Supabase, en este orden: MIGRATION_INVENTORY.sql, MIGRATION_INVENTORY_CONSUMPTION.sql, MIGRATION_INVENTORY_LOGISTICS.sql, MIGRATION_INVENTORY_ORDER_PLANS.sql y MIGRATION_INVENTORY_ASSIGNMENTS.sql.',
        ],
      },
    ],
  },
  {
    id: 'client-control-center',
    title: 'Centro de Control (Cliente)',
    navLabel: 'Centro de Control Cliente',
    summary: 'Vista de centro de control orientada a usuarios cliente.',
    sections: [
      {
        heading: 'Cómo usarlo',
        body: 'Muestra el estado de las unidades vinculadas al cliente. La edición está limitada según permisos del rol CLIENT.',
      },
    ],
  },
  {
    id: 'billing',
    title: 'Facturación de clientes',
    navLabel: 'Facturación',
    summary:
      'Elabora la facturación de intermediación y tercerización con un corte de asistencia y novedades, que puede cruzar de un mes a otro. Esta guía explica la grilla, cada parámetro, cada casilla y las reglas de días, faltas y coberturas.',
    sections: [
      {
        heading: 'Cómo se arma',
        body: 'Elija la unidad y el mes de facturación. En una liquidación real, OpsFlow carga a quien trabajó el corte, incluidos los ceses posteriores al hasta si alcanzaron a trabajar esos días. El sueldo, la asignación familiar, la condición de trabajo, el bono y la jornada salen de la ficha. Si esa persona tiene novedades de tareo en el corte, las horas extra y el bono nocturno salen solo de esas novedades. Si no hay tareo, el turno nocturno de la ficha llena las horas de bono. Los bonos variables del mes se suman al bono de la ficha. Los días salen del corte y restan todas las faltas del titular. Una falta cubierta pasa su costo a Coberturas por retenes. Usted completa horas extra y, si hace falta, descuentos. Las unidades BPO no usan este método.',
        steps: [
          'Nueva facturación pide primero Proyección o Real. Proyección es una facturación adelantada: solo se puede jalar una propuesta del Cotizador. El costo laboral copia los puestos y la cantidad de vacantes, sin nombres ni apellidos, y no trae trabajadores ni novedades de la unidad. También copia parámetros, costos operativos, administrativos y utilidad. Real usa los trabajadores del corte y sus novedades. En Real puede traer tasas y costos de cualquier liquidación anterior de la unidad, o de una propuesta; la propuesta no reemplaza al personal del corte. Si la real sale de una propuesta, el puesto queda elegido cuando el cargo o el turno coinciden. Puede cambiarlo. De ese puesto salen el sueldo, la asignación, la condición y el bono, para 1 persona. Los días y las faltas siguen el corte, y quien cesó después del hasta entra si trabajó esos días. Si hay tareo, las horas extra y el bono nocturno salen solo de esas novedades: un día de noche suma el bono de ese turno, y un día de mañana o tarde no lo suma salvo que la celda traiga horas de bono. Después elija Operativa o Histórica. Operativa se puede emitir en OpaloSis. Histórica refleja una OS que ya existe en OpaloSis, queda para corridas entre cálculos y no crea otra orden. Una histórica se arma como una proyección: pide una propuesta, copia los puestos y la cantidad, y no lee trabajadores, tareo ni novedades de la unidad. En la grilla puede subir o bajar la cantidad de cada puesto. En una histórica puede anotar el número de esa OS. El mes de servicio es el que se envía a OpaloSis y puede ser distinto del mes de facturación y del corte. El puesto queda en Diversos y el cliente solicitante toma el primero de OpaloSis. El inicio y la entrega son el tiempo de vida de la orden, no el corte de asistencia. En «Traer datos de», solo en Real, puede dejar la liquidación del mes anterior, elegir otra de esa unidad o no traer ninguna. Si no trae una liquidación anterior, el personal igual sale del corte y cada ficha aporta sueldo, asignación familiar, condición de trabajo, bono, jornada y turno. Si aplica, copie costos operativos y administrativos de esa base; esa casilla no copia la bitácora interna ni el personal. Dentro de un borrador real, Traer condiciones de una propuesta copia parámetros y costos y deja el personal. En una proyección, Cambiar propuesta reemplaza los puestos. Los datos de la orden son obligatorios para Emitir OS; en una liquidación histórica esos datos no son obligatorios.',
          'Personal: en la tabla horizontal revise sueldo, faltas y días. Lo amarillo está ajustado a mano.',
          'Operativo: materiales, equipos, maquinaria, supervisión, capacitación, EPP y uniformes u otros.',
          'Administrativo: costo financiero (tasa anual y días financiados), gestión de RRHH y estructura. Cada categoría admite varias líneas. En cada línea puede armar un detalle con concepto, costo unitario y cantidad: el monto de la línea es la suma de unitario × cantidad. Si no usa ese detalle, escribe el monto entero. El total de la categoría y el total administrativo son la suma de esas líneas.',
          'Utilidad: margen sobre el precio de venta o recargo sobre el costo, sobre todo el costo o solo el laboral.',
          'Al armar la facturación indique el PES, el mes de servicio, las fechas de la orden, el documento, el grupo, la línea, la empresa y el DNI cuando va a emitir. En un borrador, también al reabrir, el código PES se puede cambiar: elija uno ya usado en la unidad o escriba el de OpaloSis, y guarde. Ese listado no baja el catálogo de OpaloSis; al emitir, OpaloSis tiene que reconocer el código. Al final del resumen elija Factura o Nota de crédito. Factura emite esta liquidación con el total en positivo. Nota de crédito crea otra liquidación, independiente. En OpsFlow el subtotal, el IGV y el total quedan en negativo. OpaloSis recibe la orden marcada como nota de crédito; el precio y la cantidad siguen en positivo, porque su API no acepta valores negativos. Deja esta abierta para la factura de corrección. El resumen avisa cuando esa nota ya se emitió. Cuando OpaloSis crea la orden, el número queda en el resumen y en el listado: un clic copia el código. Historial muestra cada cierre y cada reapertura. Emitir una liquidación crea una orden en OpaloSis con una línea por su total. En el listado puede marcar varios borradores de factura del mismo cliente, elegir cuál consolida y emitir una sola orden: OpaloSis recibe una línea de costo por cada liquidación, con el PES, las fechas, el mes de servicio y la empresa de la que consolidó. Cada liquidación sigue en la lista, con la marca de esa emisión y el nombre de la que se usó para agrupar. Reabrir o anular una de ellas alcanza a todo el grupo. Desde una liquidación ya emitida del grupo se puede crear una nota de crédito de esa orden: OpaloSis recibe otra orden marcada como nota de crédito, con una línea por cada liquidación. El total queda en negativo dentro de OpsFlow; el precio de cada línea se envía en positivo. Cada nota queda en la lista, marcada con la que consolidó, y las de la factura siguen cerradas. La orden anterior queda en OpaloSis. Una liquidación histórica no muestra Emitir ni Agrupar: Guardar en histórico la cierra sin crear orden. El número de OS que usted anotó queda en el listado. En una liquidación operativa, Cerrar sin emitir la deja terminada sin crear la orden: sirve para corridas entre cálculos, por ejemplo para comparar lo emitido al inicio con lo realmente ocurrido. Las dos quedan cerradas. Para corregirlas hay que reabrirlas. Una histórica reabierta sigue sin poder emitirse. Una real o una proyección reabierta vuelve a borrador y puede emitirse.',
          'Si guarda un borrador operativo sin los datos de la orden, al abrirlo aparecen solo los que faltan, para poder Emitir OS. El PES queda siempre en el borrador, aunque ya tuviera código. Una liquidación histórica no pide esos datos. Una liquidación emitida, cerrada o histórica ya no los muestra.',
          'Un mismo mes puede tener varias liquidaciones de la misma unidad. Nueva facturación siempre crea otra; no reemplaza la que ya está. Cada liquidación recibe un código interno LIQ, cada corrida un código COR y cada nota de corrida un código NOT. Ese código no cambia aunque se edite el título. Un clic lo copia. El buscador del listado filtra mientras escribe, por código, cliente, unidad, título, periodo, OS, nota, cerrada o la palabra histórica. El filtro separa borradores, emitidas, cerradas, históricas y papelera. Las cerradas y las históricas también salen en la lista general. Debajo de los filtros hay una leyenda de tipos y estados. Una nota de corrida ya emitida aparece en esa misma lista, con su código, su OS y el monto con signo. Un superadministrador envía una a la papelera desde la lista. Si la liquidación estaba agrupada, la papelera y la restauración alcanzan a todo el grupo. El filtro Papelera la muestra, y desde ahí se restaura o se elimina del sistema. Si estaba cerrada, al restaurarla vuelve como Cerrada. Las demás del mes no se tocan. Si ya tenía orden en OpaloSis, esa orden se anula allá.',
          'En el listado, Exportar Excel descarga la relación que se ve en pantalla: código interno, periodo, tipo, código o corte, cliente, unidad, estado, orden de servicio, emisión agrupada, montos y último ajuste. Incluye las notas de corrida ya emitidas. Respeta la búsqueda, el cliente y el estado elegidos. Los montos quedan como números y la última fila suma el total.',
          'Fórmulas la ve un administrador. Publicar método cambia el cálculo de las liquidaciones, incluidas las que se creen después. Al reabrir una propuesta se elige si el cálculo toma el método publicado o se queda como estaba. Traer método publicado lo copia en un borrador.',
          'Excel: descarga la liquidación en horizontal, ajustada a una sola hoja A4. PDF: descarga la misma liquidación. Al emitir, OpsFlow envía ese PDF como adjunto de la orden nueva en OpaloSis. Si la orden agrupa varias liquidaciones, el PDF lleva una sección por cada una.',
          'Si marca «Con fórmulas» antes de descargar, el archivo incluye las fórmulas de cada monto. Las hojas Cálculo y Parámetros muestran de dónde sale cada cifra. Si cambia un dato o una tasa, Excel vuelve a calcular.',
        ],
        tips: [
          'Cada pestaña tiene una bitácora interna. Esas notas no salen en el Excel, el PDF ni en las corridas.',
          'Guardar estas condiciones para la unidad reutiliza tasas, casillas, utilidad, consideraciones y gastos administrativos el mes siguiente. No cambia la liquidación que ya está abierta.',
          'Si la pantalla pide la migración, ejecute migrations/MIGRATION_CLIENT_BILLING.sql en Supabase. Para corridas y notas, ejecute también migrations/MIGRATION_CLIENT_BILLING_RUNS.sql. Para guardar la orden y el sustento de esas notas, ejecute migrations/MIGRATION_CLIENT_BILLING_NOTE_OS.sql. Si esa migración ya se ejecutó sin las columnas de sustento, ejecute también migrations/MIGRATION_CLIENT_BILLING_NOTE_SUSTENANCE.sql. Para las fórmulas publicadas, ejecute migrations/MIGRATION_CLIENT_BILLING_FORMULAS.sql. Para archivar liquidaciones, ejecute migrations/MIGRATION_CLIENT_BILLING_ARCHIVE.sql. Para los códigos internos LIQ, COR y NOT, ejecute migrations/MIGRATION_CLIENT_BILLING_CODES.sql.',
        ],
      },
      {
        heading: 'Columnas de la grilla de personal',
        body: 'Cada fila es un trabajador del corte. El pie de la tabla suma solo a quienes tienen marcada la casilla de incluido. Una persona sin esa casilla se ve atenuada y no entra al costo, al Excel ni a la utilidad.',
        steps: [
          'Trabajador y puesto vienen de la ficha. Puede corregir el texto. Agregar crea una fila manual, sin ficha, y el ícono de basura la quita.',
          'Inicio y cese son las fechas de la ficha. Si hay cese, los días a pagar van desde el Desde del corte hasta esa fecha.',
          'Sueldo es el sueldo contractual del mes. Si lo cambia, también cambia la base de Vida Ley y SCTR.',
          'Días corte son los días del rango antes de restar faltas. No se editan.',
          'Faltas son las faltas sin cobertura. Se restan de los días del titular y no se facturan. El mismo día no se descuenta dos veces.',
          'Cubiertas son las faltas que sí tuvieron cobertura. También se restan de los días del titular. El costo de ese día pasa a Coberturas por retenes, sin el nombre del trabajador.',
          'Días son los días que se facturan al titular: días del corte menos faltas sin cobertura menos faltas cubiertas. Si usted los escribe, ese valor se conserva al recalcular faltas. Clic derecho sobre esa celda amarilla la devuelve a lo que calcula el corte.',
          'Días vac. son los días de vacaciones gozadas en el corte. Su sueldo entra a las cargas y no se vuelve a sumar como remuneración.',
          'Asig. fam. es la asignación familiar de esa persona. Quien no tiene hijos menores de 18 años queda en cero. El monto de referencia está en Parámetros.',
          'HE día 25 h y S/, y HE día 35 h y S/, son las horas extra diurnas y su importe. Si escribe el importe, ese monto reemplaza la fórmula. Si vuelve a escribir las horas, el importe se calcula de nuevo.',
          'HE noche 25 h y S/, y HE noche 35 h y S/, funcionan igual para las horas extra nocturnas.',
          'Bono h y Bono S/ son las horas de bono nocturno y su importe. Un importe escrito a mano reemplaza la fórmula hasta que cambie las horas. Si hay tareo, cada día de turno noche suma las horas por día de la liquidación, y un día de mañana, tarde, descanso, falta, vacaciones o cese no suma bono. Las marcas de bono nocturno y las horas extra de la celda se suman tal cual. Sin tareo, el turno nocturno de la ficha llena esas horas.',
          'Esas horas extra y ese bono no se miden con la entrada y la salida. La ficha solo confirma que la marca del día está completa. Lo que se cobra es lo que dice el tareo: el turno elige el bono, y cada marca de horas extra suma en su columna. Un día de 8 horas no trae extras. Un día de 10 o de 12 trae las horas que pasan de 8, diurnas o nocturnas según el turno, no según la hora del reloj. Si ese día es feriado trabajado, el tareo guarda además 8 horas en HT. La liquidación cobra las extras y el bono del turno, que no son iguales de mañana que de noche.',
          'Cond. trab. y Bonos entran a la remuneración total y al costo. No entran a la remuneración que alimenta vacaciones, gratificación, CTS, feriados ni EsSalud. El bono de la ficha llega solo; los bonos variables del mes se le suman.',
          'Descuentos, antes de Factor, resta un monto a esa persona por gastos u otros. Plantilla descarga el archivo. Cargar lee DNI, nombre y monto, y aplica el descuento por el DNI. Varias filas del mismo DNI se suman. Quien no viene en el archivo conserva su descuento. El nombre de la planilla no relaciona: solo ayuda a revisarla.',
          'Factor multiplica el costo del mes de esa persona. 1 lo deja igual. El descuento se resta después. El pie de la tabla no suma los factores.',
          'Base EsSalud se muestra cuando EsSalud es un porcentaje. En monto fijo la celda muestra una raya.',
          'Rem. básica es el sueldo prorrateado por los días facturados. Rem. cargas es la base de vacaciones, gratificación, CTS, feriados y EsSalud.',
          'Vacaciones, Gratific., CTS, Feriado, EsSalud, Vida Ley, SCTR y Costo son el resultado. Costo ya incluye el factor y resta el descuento.',
        ],
        tips: [
          'El clic derecho sobre un monto calculado abre un adicional. La grilla sigue mostrando el calculado y no muestra el adicional ni su explicación. Sin explicación no se guarda. El monto entra al costo de ese trabajador y no cambia las otras fórmulas.',
          'Actualizar, junto a la tabla, vuelve a leer de la ficha el sueldo, la asignación familiar, la condición de trabajo, el bono, la jornada y el turno, y las faltas del corte. Los días se recalculan restando todas las faltas. Si el puesto de la propuesta ya está elegido, el sueldo, la asignación, la condición y el bono siguen siendo los del puesto; los días igual siguen el corte. Los días editados a mano, un descuento ya cargado y un importe que usted cambió se conservan.',
          'Para devolver una sola celda, haga clic derecho sobre esa celda amarilla. Vuelve solo ese valor: días, sueldo, asignación, condición, bono, horas o el importe de una hora extra o del bono. Las demás celdas a mano de esa fila se conservan. Si son los días, se vuelve a leer el corte. El ícono de la fila devuelve todas las celdas a mano de esa persona. Volver al cálculo, junto a Actualizar, deshace las de toda la tabla. Si hay puesto de propuesta, el sueldo y esos montos vuelven al puesto. Conserva descuentos, factor, días de vacaciones y adicionales. Después hay que Guardar.',
          'Junto a Costos, Asistencia muestra el corte día por día (✓ completa, ½ incompleta, F falta, T tardanza) y Novedades muestra el tareo, con lo cargado a mano, lo importado de SIA y lo que Autocompletar vacías trajo del Consolidado. Costos regresa a los importes.',
        ],
      },
      {
        heading: 'Cómo se calcula cada monto',
        body: 'La hora sale de dividir el sueldo entre los días del mes y las horas por día. De fábrica son 30 días y 8 horas. Si un administrador publicó otras fórmulas, la vista previa al pie de Parámetros muestra la que está vigente. Los valores de fábrica de abajo son los que trae una liquidación nueva.',
        steps: [
          'Remuneración básica = sueldo ÷ días del mes × días facturados.',
          'Hora extra diurna 25% = (sueldo + asignación familiar, si esa casilla está marcada) ÷ días del mes ÷ horas por día × 1.25 × horas. El 1.25 es la hora con el recargo del 25%.',
          'Hora extra diurna 35% usa el mismo camino con el factor 1.35.',
          'Hora extra nocturna = (sueldo + recargo nocturno sobre el sueldo, si esa casilla está marcada + asignación familiar, si esa casilla está marcada) ÷ días del mes ÷ horas por día × 1.25 o 1.35 × horas. El recargo se suma solo al sueldo. La asignación, cuando entra, no lleva ese recargo encima.',
          'Bono nocturno = (sueldo + asignación familiar, si esa casilla está marcada) ÷ días del mes ÷ horas por día × recargo nocturno × horas de bono. No usa 1.25 ni 1.35: usa el porcentaje de recargo, de fábrica 35%.',
          'Sueldo de vacaciones gozadas = sueldo ÷ días del mes × días de vacaciones, sin superar el sueldo que todavía no se pagó como remuneración básica. Alimenta las cargas y no se suma otra vez en la remuneración total.',
          'Remuneración para cargas = remuneración básica + asignación familiar + las cuatro horas extra + bono nocturno + sueldo de vacaciones. No incluye condición de trabajo ni bonos variables.',
          'Remuneración total = remuneración básica + asignación familiar + las cuatro horas extra + bono nocturno + condición de trabajo + bonos. Es la que entra al costo del mes.',
          'Vacaciones = remuneración para cargas × tasa. De fábrica es 1/12, cerca de 8.333%.',
          'Gratificación = remuneración para cargas × factor de bonificación extraordinaria × tasa de gratificación. De fábrica el factor es 1.09, por el 9% de bonificación, y la tasa es 16.67%.',
          'CTS = remuneración para cargas × tasa. De fábrica es 9.72%.',
          'Feriados = remuneración para cargas × tasa, solo si Incluir feriados está marcado. De fábrica la tasa es (1 ÷ 30) × (18 ÷ 12), el 5%.',
          'Base de EsSalud = el mayor entre remuneración para cargas + vacaciones + feriados, y la remuneración mínima vital más la asignación familiar de ese trabajador. Si no tiene asignación, el piso es solo la RMV. La gratificación no entra. Esta misma regla corre en la propuesta y en la liquidación.',
          'EsSalud en porcentaje = base × tasa. De fábrica es 9%. Sin asignación familiar no baja de S/ 110.70. Con asignación de S/ 123 el piso sube a S/ 121.77. Si la base calculada es mayor, EsSalud usa esa base y queda por encima del piso.',
          'EsSalud en monto fijo = el mismo monto en soles para cada trabajador incluido, sin mirar el sueldo ni la base.',
          'Vida Ley = (sueldo contractual + asignación familiar) × tasa, solo si la casilla está marcada. Usa el sueldo completo, no los días ni las horas extra ni las vacaciones. De fábrica es 0.396%.',
          'SCTR usa la misma base que Vida Ley: sueldo contractual + asignación familiar, por su tasa, solo si la casilla está marcada. De fábrica es 1.65% (0.78% + 0.87%).',
          'Costo del mes = remuneración total + vacaciones + gratificación + CTS + feriados + EsSalud + Vida Ley + SCTR + los adicionales de cada celda.',
          'Costo de la persona = costo del mes × factor. El costo laboral de la liquidación suma solo a las personas incluidas.',
        ],
        tips: [
          'Un adicional no vuelve a entrar en vacaciones, gratificación, CTS, feriados ni EsSalud. Solo se suma al costo.',
          'Escribir el importe de una hora extra o del bono apaga la fórmula de esa celda hasta que cambie las horas.',
        ],
      },
      {
        heading: 'Parámetros, uno por uno',
        body: 'Están en la pestaña Parámetros, salvo la utilidad y el costo financiero, que están en el resumen del mes y en Administrativo. Cámbielos solo si el contrato de la unidad usa otras tasas. Los porcentajes se escriben como 9 para 9%: OpsFlow los guarda como 0.09.',
        steps: [
          'Asignación familiar (S/): monto de referencia para quien tiene hijos menores de 18 años. De fábrica es S/ 113. En la grilla cada persona puede tener otro monto, incluso cero.',
          'Vacaciones %: tasa sobre la remuneración para cargas. 1/12 se ve como 8.333%.',
          'Gratificación %: tasa de gratificación sobre la remuneración para cargas. De fábrica 16.67%.',
          'Factor de bonificación extraordinaria: multiplica la gratificación. 1.09 incorpora el 9% de bonificación extraordinaria. No es un porcentaje: 1 deja la gratificación sin ese 9% y 1.09 la aumenta.',
          'CTS %: tasa sobre la remuneración para cargas. De fábrica 9.72%.',
          'Provisión feriados %: tasa sobre la remuneración para cargas. De fábrica 5%. Solo corre si Incluir feriados está marcado.',
          'EsSalud, forma: Porcentaje de la base, o Monto fijo igual para cada trabajador e independiente del sueldo. En una liquidación ya guardada, el botón de esta sección guarda solo el EsSalud y recalcula el total, sin volver a leer la asistencia. En una emitida también puede cambiarse ahí. En una cerrada, en una histórica y en una anulada no se edita: la cerrada o la histórica hay que reabrirla.',
          'EsSalud %: tasa cuando la forma es porcentaje. De fábrica 9%.',
          'Remuneración mínima vital (S/): el número que usted escribe en Parámetros. No sale del sueldo ni de la asistencia. Es el piso de la base de EsSalud en porcentaje, el mismo en la propuesta y en la liquidación. Si el trabajador tiene asignación familiar, el piso suma ese monto. Vigente S/ 1,230 desde el 1 de octubre de 2026. Con la tasa de 9% y sin asignación, el EsSalud no baja de S/ 110.70. No se deja en cero. Una liquidación armada desde una propuesta copia la RMV de esa propuesta.',
          'Monto de EsSalud por trabajador (S/): solo en monto fijo. El mismo importe para cada persona incluida.',
          'Vida Ley %: tasa sobre sueldo contractual más asignación familiar. De fábrica 0.396%.',
          'SCTR %: tasa sobre la misma base de Vida Ley. De fábrica 1.65%.',
          'IGV %: se calcula sobre el total sin IGV, ya restado el descuento. De fábrica 18%. El total principal de la liquidación no lo incluye; se muestra aparte como Total con IGV.',
          'Factor hora extra 25%: 1.25 es la hora con el recargo del 25%. Sirve para HE día 25% y HE noche 25%.',
          'Factor hora extra 35%: 1.35 es la hora con el recargo del 35%. Sirve para HE día 35% y HE noche 35%.',
          'Recargo nocturno %: 35 se guarda como 0.35. Entra al bono nocturno y, si la casilla correspondiente está marcada, a la base de la hora extra nocturna.',
          'Días del mes: divisor del sueldo para la remuneración básica, las horas extra, el bono y el sueldo de vacaciones. De fábrica 30, aunque el mes calendario tenga 28, 29 o 31 días.',
          'Horas por día: divisor de la hora. De fábrica 8. Con 30 y 8, la hora es sueldo ÷ 240.',
          'Tasa anual del costo financiero: está en Administrativo. De fábrica 20%.',
          'Días financiados: multiplican el costo financiero. En cero, el costo financiero es cero aunque la tasa anual tenga valor.',
          'Utilidad, modo: Margen sobre el precio de venta, o Recargo sobre el costo. Está en el resumen del mes.',
          'Utilidad, tasa %: de fábrica 10%. En margen sobre el precio no pasa de 95%.',
          'Utilidad, base: Todo el costo (laboral + coberturas + operativo + administrativo) o Solo laboral. Solo laboral también incluye las coberturas, porque ese costo salió del día del titular.',
          'Consideraciones que salen en el Excel: texto libre que el cliente lee al final del archivo. No cambia ningún cálculo.',
        ],
      },
      {
        heading: 'Casillas y qué cambia cada una',
        body: 'Una casilla marcada mete ese componente en la fórmula. Desmarcada, ese componente queda en cero o fuera de la base. El resto del cálculo no se reescribe por sí solo.',
        steps: [
          'Asignación familiar en hora extra diurna: marcada, la asignación se suma al sueldo antes de calcular HE día 25% y HE día 35%. Desmarcada, la hora diurna sale solo del sueldo. De fábrica está marcada.',
          'Asignación familiar en hora extra nocturna: marcada, la asignación entra a HE noche 25% y HE noche 35%, sin el recargo nocturno encima. Desmarcada, la hora nocturna no lleva asignación. De fábrica está marcada.',
          'Recargo nocturno sobre el sueldo en hora extra nocturna: marcada, a la base de HE noche se le suma sueldo × recargo nocturno. Desmarcada, la hora nocturna no lleva ese recargo. De fábrica está marcada.',
          'Asignación familiar en el bono nocturno: marcada, la asignación entra a la base del bono. Desmarcada, el bono sale solo del sueldo. De fábrica está desmarcada.',
          'Acumular las horas extra nocturnas en el bono nocturno: marcada, el Excel del cliente omite las columnas HE noche 25% y HE noche 35% y suma esos importes a Bono nocturno, además del bono que ya correspondía. Las horas extra diurnas siguen en su columna. Vacaciones, gratificación, CTS, EsSalud y el costo no cambian: la remuneración para cargas ya sumaba las horas nocturnas y el bono por separado, y el total es el mismo. De fábrica está desmarcada.',
          'Al marcar esa casilla, en Personal aparecen Detalle real y Bono acumulado. Detalle real deja cada hora en su columna y sigue siendo editable. Bono acumulado muestra HE noche en cero y pasa esas horas y esos importes a Bono h y Bono S/. La columna de bono se resalta. Para volver a editar las horas nocturnas, regrese a Detalle real.',
          'Incluir SCTR: marcada, calcula SCTR. Desmarcada, SCTR queda en cero y el Excel puede omitir la columna. De fábrica está marcada.',
          'Incluir Vida Ley: igual que SCTR, para Vida Ley. De fábrica está marcada.',
          'Incluir feriados: marcada, calcula la provisión de feriados. Desmarcada, feriados queda en cero. De fábrica está marcada.',
          'Traer datos de, al armar una liquidación Real: deja la del mes anterior, elige cualquier otra liquidación de la unidad o no trae ninguna. De esa base salen las tasas, el servicio y las consideraciones. El personal sale del corte, también quien cesó después del hasta si trabajó esos días. Si no trae ninguna, cada ficha aporta sueldo, asignación familiar, condición de trabajo, bono, jornada y turno. Con tareo, el bono y las horas extra salen de las novedades. Sin tareo, el turno nocturno de la ficha carga las horas de bono. Una proyección no usa esta casilla: su costo laboral sale de la propuesta.',
          'Copiar costos operativos y administrativos de esa base: solo al armar una liquidación nueva. Trae los ítems de la base elegida. No copia la bitácora interna.',
          'Incluido, al inicio de cada fila: mete o saca a esa persona del costo laboral, del Excel y de la utilidad.',
        ],
        tips: [
          'Guardar estas condiciones para la unidad recuerda también las casillas. Una liquidación ya guardada conserva las casillas con las que se calculó, hasta que usted las cambie en esa liquidación.',
        ],
      },
      {
        heading: 'Del costo laboral al total',
        body: 'El resumen del mes parte el total sin IGV en laboral, coberturas por retenes, operativo, administrativo y utilidad.',
        steps: [
          'Costo laboral: suma del costo de las personas incluidas, ya restadas todas sus faltas.',
          'Coberturas por retenes: costo de los días cubiertos. Entra al total, a la base de utilidad y al IGV. En las fórmulas, ese monto se suma al costo laboral.',
          'Operativo: cada ítem entra con el monto mensual que usted escribe.',
          'Costo financiero = (costo laboral + coberturas + costo operativo) × (tasa anual ÷ 365) × días financiados. En el ítem puede dejar Usar fórmula o escribir un monto.',
          'Administrativo: gestión de RRHH, estructura y el costo financiero. Cada línea puede llevar un detalle (concepto, costo unitario y cantidad) o un monto entero. Cada categoría suma sus líneas. Entra a la utilidad cuando la base es Todo el costo.',
          'Margen sobre el precio: la utilidad sale de la tasa aplicada al precio. Con 10% y una base de 90, el precio queda en 100 y la utilidad en 10. La tasa no pasa de 95%.',
          'Recargo sobre el costo: utilidad = base × tasa. Con 10% sobre 100, la utilidad es 10.',
          'Total sin IGV = laboral + coberturas + operativo + administrativo + utilidad − descuento.',
          'Descuento: un monto de esta liquidación. Exige una justificación. Sin ese texto no resta ni se guarda. El Excel lo muestra con su descripción, y el IGV se calcula sobre el total ya descontado.',
          'IGV = ese total × la tasa de IGV. Total con IGV los suma. El archivo y el total principal muestran el monto sin IGV, y el IGV al lado.',
        ],
      },
      {
        heading: 'Tipos y estados del listado',
        body: 'El tipo dice cómo se armó la liquidación. El estado dice en qué punto está. Una real puede quedar Cerrada sin OS: es el cálculo de lo ocurrido, para restarlo contra lo que se emitió al inicio.',
        steps: [
          'Proyección: facturación adelantada con puestos de la propuesta.',
          'Real: lo ocurrido en el corte, con trabajadores y novedades.',
          'Histórica: reconstrucción de una OS anterior, con puestos y sin tareo.',
          'Borrador: en armado; todavía puede emitirse o cerrarse.',
          'Emitida: ya tiene OS.',
          'Cerrada: cálculo terminado, sin OS; se usa en corrida entre cálculos.',
          'Histórica, como estado: histórica ya guardada para corrida; no crea OS.',
          'Nota emitida: ajuste de corrida ya enviado a OpaloSis.',
          'Anulada: en papelera.',
        ],
      },
      {
        heading: 'Corridas entre cálculos',
        body: 'Puede restar dos cálculos ya guardados: el vigente de una liquidación, una corrida anterior de la misma liquidación, el mes previo u otra unidad. La diferencia del total sin IGV se convierte en un ítem de nota de crédito o de nota de débito. Usted elige cuál de las dos es. Lo habitual es restar la liquidación emitida al inicio contra la real cerrada de lo ocurrido. Si las primeras liquidaciones se emitieron como reales, esa emitida también sirve de base.',
        steps: [
          'Guarde la liquidación. Cada guardado deja una corrida. La primera vez que vuelva a guardar una liquidación antigua, OpsFlow conserva también el cálculo que ya estaba. Una liquidación histórica también deja corridas: sirve para restar el reflejo de una OS que ya se creó en OpaloSis contra un cálculo posterior.',
          'En el listado use «Corrida entre cálculos», o dentro de una liquidación use «Corrida». Cada cálculo se identifica por su código interno, título, periodo, si es vigente o una corrida anterior, fecha y hora de guardado, OS si ya tiene, monto y si es histórica. El vigente usa el código LIQ de la liquidación. Una corrida anterior usa su código COR y, al lado, el LIQ de esa liquidación. Debajo de los selectores aparece la ficha de cada cálculo elegido, con «Abrir esta liquidación» para entrar al detalle sin buscarla en el listado.',
          'Elija el cálculo y el cálculo a restar. La tabla muestra laboral, operativo, administrativo, utilidad y el total. Las coberturas por retenes entran en el total; si cambian, la diferencia del total las refleja.',
          'Elija nota de crédito si el cliente debe pagar menos, o nota de débito si debe pagar más. El ítem usa el valor absoluto del total sin IGV.',
          'Cada nota tiene PDF y Excel de sustento. La primera hoja muestra las OS o los cálculos que se restan, la diferencia por concepto y por trabajador, y lo que queda por facturar o emitir en nota de crédito. Las hojas siguientes son las dos liquidaciones completas, igual que el PDF y el Excel de una liquidación. En la nota también puede abrir la liquidación de cada cálculo.',
          'Mientras la nota está en borrador o reabierta, permanece en Corrida entre cálculos. Emitir crea la orden en OpaloSis con el PES, las fechas, el mes de servicio, el grupo, la línea, la empresa y el DNI de la liquidación de origen. Sin el PDF de sustento la orden no se crea. Ese PDF se adjunta a la OS; si OpaloSis no lo acepta a la primera, OpsFlow lo reintenta. Si aun así no queda adjunto, la lista muestra Adjuntar PDF. El precio se envía en positivo. Una nota de crédito queda marcada como tal en OpaloSis. Si OpaloSis no registra la orden, la nota sigue en borrador. Al emitir, la nota sale de la corrida y queda en el listado de liquidaciones, con su OS, como cualquier otra emitida. Desde esa fila abre el detalle, descarga el sustento y puede abrir las dos liquidaciones. Reabrir la devuelve a Corrida entre cálculos. Reabrir o anular no borra esa orden: se anula a mano en OpaloSis. Si vuelve a emitir, se crea otra orden.',
        ],
      },
      {
        heading: 'Corte de asistencia y novedades',
        body: 'El mes de facturación identifica la liquidación. El rango de fechas define de qué días se leen el tareo, las novedades de Mattermost y la asistencia, y cuántos días se facturan a cada trabajador. Ese corte puede empezar o terminar a mitad de mes, y puede incluir días de dos meses.',
        steps: [
          'Al crear una liquidación real aparecen «Asistencia y novedades desde» y «hasta». Por defecto cubren el mes completo. Si cambia el mes, las fechas vuelven al primer y al último día de ese mes para que pueda ajustarlas. Una proyección y una histórica no usan ese corte.',
          'Dentro de una liquidación real, el bloque «Corte de asistencia y novedades» está siempre visible. Al cambiar las fechas, pulse Recalcular faltas. En una proyección o en una histórica ese bloque no aparece.',
          'En Personal de una liquidación real, junto a la tabla, use Asistencia o Novedades para ver el corte día por día de cada trabajador sin volver a la unidad. Novedades es el tareo: marcas a mano, las traducidas del informe de SIA y las que Autocompletar vacías llenó desde el Consolidado. Un día que SIA dejó en cero no trae novedad de tareo. Costos regresa a los importes. Una histórica muestra puestos y cantidad, igual que una proyección.',
          'Guardar o Emitir OS también recalcula las faltas si el rango todavía no se había aplicado. Los días que usted ya ajustó a mano se conservan. Cerrar sin emitir no vuelve a leer la asistencia: deja los días y los montos como estaban, para poder usar esa real en una corrida entre cálculos.',
          'El listado muestra el corte debajo del mes de facturación.',
        ],
      },
      {
        heading: 'Cómo se cuentan los días',
        body: 'En una liquidación real los días salen del corte y de la asistencia. El mes comercial tiene 30 días, aunque el calendario tenga 28, 29 o 31. Toda falta del titular se resta de sus días. Si esa falta quedó cubierta, el costo del día no se pierde: pasa a Coberturas por retenes. Si quedó descubierta, no se factura. El corte puede tener como máximo 62 días.',
        steps: [
          'Quien trabaja todo un mes calendario parte de 30 días comerciales. Cada falta, cubierta o no, resta un día al titular.',
          'Un corte más corto, por ejemplo del 16 al 30, factura esos días (15), menos las faltas de ese rango.',
          'Un corte que cruza de mes, por ejemplo del 26 de marzo al 25 de abril, factura hasta 30 días, para no superar el sueldo mensual.',
          'Quien ingresa o cesa dentro del corte se prorratea solo por los días que caen en ese rango. Las faltas de esos días también se restan. Quien cesa después del hasta entra igual si trabajó el corte, y las faltas de esos días se restan. El día del cese entra si cae dentro del corte y de la relación laboral.',
          'Si la liquidación real sale de una propuesta, el puesto elegido fija sueldo, asignación, condición y bono. Los días siguen el corte y la asistencia. Actualizar no deja los días congelados por ese puesto.',
          'Si gozó vacaciones, escriba esos días en Días vac. El sueldo sigue prorrateado por Días. Vacaciones, gratificación, CTS, feriados y EsSalud usan también el sueldo base de esos días, sin superar el sueldo mensual. Ese sueldo no se suma otra vez como remuneración. Vida Ley y SCTR no usan esos días: toman el sueldo establecido y la asignación familiar completos.',
        ],
        tips: [
          'Use Actualizar, junto a la tabla de personal, para volver a leer sueldos, bonos y faltas del corte. Un borrador armado antes de estas reglas necesita Actualizar para tomarlas. Si Días quedó editado a mano, Actualizar no lo cambia: clic derecho sobre esa celda, o Volver al cálculo.',
          'Las unidades BPO no se facturan por este método.',
        ],
      },
      {
        heading: 'Faltas, descansos y qué manda cada fuente',
        body: 'La liquidación real lee el tareo, Mattermost y la asistencia importada del mismo corte. El objetivo es no facturar un día que el titular no trabajó, y no tratar como falta un descanso médico o una licencia que SIA ya reconoció.',
        steps: [
          'Una falta del tareo, de SIA o de la asistencia importada entra si cae dentro del corte y dentro de las fechas de esa persona en la unidad.',
          'Una falta de Mattermost entra si SIA dice falta o asistencia ese día, o si SIA no trajo otra marca. Así se descuenta el día y no se paga de más.',
          'Si SIA dice descanso médico, licencia u otra marca que no es falta, manda SIA. Ese día no se resta como falta, aunque Mattermost haya avisado una inasistencia.',
          'En Mattermost, un aviso de salud descuenta como falta simple mientras el estado no sea Descanso médico. Con ese estado, el día deja de tratarse como falta.',
          'Una tardanza no descuenta el día. Un permiso o licencia de Mattermost tampoco entra como falta de este cálculo.',
          'La licencia sin goce del tareo sí se resta, igual que una falta.',
          'El mismo día no se descuenta dos veces, aunque aparezca en el tareo, en Mattermost y en la asistencia importada.',
          'La asistencia importada entra solo mientras el archivo siga cargado.',
          'SIA no tiene una marca de falta cubierta. El código 113, Falta cubierta por reten, no decide la cobertura de la liquidación. Si aparece, el día se trata como falta del titular y la cobertura sigue las reglas de Mattermost y de retenes.',
        ],
      },
      {
        heading: 'Coberturas por retenes',
        body: 'Cuando el titular falta, el puesto a veces lo cubre un retén. La liquidación real muestra esa cobertura aparte, para valorizarla sin mezclarla con los días del titular y sin poner nombres de trabajadores en esa línea. El razonamiento es este: primero se resta el día al titular; después, si hubo cobertura, se factura el costo de ese mismo día en la categoría Coberturas por retenes; si no hubo cobertura, ese día no se cobra.',
        steps: [
          'Toda falta del corte se resta de los días del titular, esté cubierta o no. El sueldo y las cargas de esa persona bajan por esos días.',
          'Si Mattermost tiene esa falta de esa persona y ese día, manda Mattermost. Con cobertura, el costo del día pasa a Coberturas por retenes. Sin cobertura, si la marca dice que no aplica, o si Mattermost no indicó cobertura, el día no se factura.',
          'Si SIA o el tareo tienen una falta y Mattermost no tiene ese día de esa persona, se mira la unidad de retenes. Cada retén asignado a esa unidad en esa fecha puede cubrir una falta. Las faltas que sobran quedan descubiertas y no se facturan. Una asignación cancelada no cubre.',
          'Los retenes no se usan para contradecir a Mattermost. Si Mattermost ya dijo si hubo o no cobertura, esa marca cierra el día.',
          'El costo de la cobertura es lo que se le restó al titular por ese día: la diferencia del costo laboral de esa persona al devolverle esos días. No se usa la tarifa de la propuesta ni el sueldo del retén.',
          'La línea dice Coberturas por retenes. Si en el mismo corte hay coberturas de más de un turno, puede haber una línea por turno. Ninguna línea lleva el nombre del titular ni del retén.',
          'Esa categoría entra al total sin IGV, a la utilidad y al IGV. En pantalla, en el PDF y en el Excel se ve aparte del costo laboral.',
          'Una proyección no usa esta categoría: no lee faltas ni retenes del corte.',
          'El cuadro de Ausentismo del Dashboard junta faltas y retenes para la operación. La liquidación usa las reglas de esta ayuda: Mattermost primero, y retenes solo cuando Mattermost no tiene esa falta.',
        ],
        tips: [
          'La asignación del retén pide unidad y fecha. No pide el trabajador cubierto. Por eso, cuando Mattermost no está, un retén de esa unidad y ese día cubre una falta de esa unidad, no a una persona nombrada.',
          'Si usted edita Días a mano, ese número se conserva. Las faltas cubiertas siguen alimentando Coberturas por retenes con el conteo del último recálculo. Revise las dos cosas antes de emitir.',
        ],
      },
    ],
  },
  {
    id: 'trainings',
    title: 'Capacitaciones',
    navLabel: 'Capacitaciones',
    summary:
      'Temas por puesto, certificados y actas asignados a un trabajador. El registro queda en su récord y el PDF se puede descargar, también desde el usuario cliente.',
    sections: [
      {
        heading: 'Temas',
        body: 'Un tema describe la capacitación y puede asociarse a uno o varios puestos. Si no marcas puestos, sirve para cualquiera.',
        steps: [
          'Abre Capacitaciones y entra a Temas y puestos.',
          'Crea el tema con nombre, horas y los puestos a los que aplica.',
        ],
      },
      {
        heading: 'Emitir certificado o acta',
        body: 'Cada trabajador recibe su propio documento. El código queda en sus capacitaciones, dentro de la ficha de la unidad.',
        steps: [
          'Elige certificado o acta, la unidad y uno o más trabajadores activos.',
          'Usa un tema del catálogo o escribe otro, e indica la fecha. Horas, instructor y nota son opcionales.',
          'Al guardar, el registro se suma al récord de cada trabajador seleccionado.',
        ],
        tips: [
          'El puesto impreso es el puesto actual de la ficha.',
          'El cliente ve las capacitaciones de sus unidades y puede descargar el PDF. No puede crear ni eliminar registros.',
        ],
      },
    ],
  },
  {
    id: 'quotes',
    title: 'Cotizador de propuestas',
    navLabel: 'Cotizador',
    summary:
      'Arma una propuesta técnico económica con el mismo cálculo de una liquidación y la emite en el formato PES.',
    sections: [
      {
        heading: 'Cómo se arma',
        body: 'Cada puesto se calcula como una fila de liquidación para 1 persona: sueldo, días, asignación familiar, condición de trabajo, bonos, horas extra y cargas. La cantidad multiplica solo el costo laboral total. Los costos operativos, los gastos administrativos y la utilidad se suman sobre ese total.',
        steps: [
          'Nueva propuesta: cliente, servicio, dirección, atención y meses. Puede tomar el nombre desde una unidad, o reutilizar un borrador o una propuesta ya emitida. La nueva sale con otro código y la anterior no cambia. En la lista, Reutilizar abre ese mismo paso.',
          'Puestos: una fila por puesto, siempre de 1 persona. En Jornada elija Full time o Part time. Las horas extra y el bono nocturno se escriben en horas; el importe en soles lo calcula el mismo método de una liquidación. La cantidad multiplica solo la columna Costo total.',
          'Operativo: cada concepto se completa con cantidad, precio unitario y frecuencia. El total de la fila es la multiplicación de esos tres valores y entra a la propuesta. En el PDF, esa tabla muestra las tres columnas y el total. Administrativo: cada categoría admite varias líneas. En cada línea puede armar un detalle con concepto, costo unitario y cantidad; el monto de la línea es la suma de unitario × cantidad. Si no usa ese detalle, escribe el monto entero. Puede elegir si la propuesta lista cada línea o solo el total. El costo financiero puede usar la tasa y los días de Parámetros, o escribir el monto con Escribir monto.',
          'Parámetros: tasas de cargas, utilidad e IGV. Si la propuesta mezcla full time y part time, al final aparecen las cargas del part time (vacaciones, gratificación, CTS, feriados, EsSalud, Vida Ley, SCTR y horas por día). Esas tasas solo entran en los puestos part time. Al reabrir, elija si actualiza el cálculo con las fórmulas publicadas o lo deja como estaba. Traer método publicado copia las fórmulas en un borrador.',
          'Bitácora: en Puestos, Operativo, Administrativo y Parámetros puede anotar el sustento de esa categoría. La utilidad tiene su propia bitácora, debajo de Parámetros. El número de la pestaña indica cuántas notas hay. Esas notas quedan en la propuesta para el equipo y no salen en el PDF. Reutilizar copia también esas notas.',
          'Condiciones y notas: el alcance describe en qué consiste el servicio. Modalidad, plazo, facturación, crédito, corte, emisión de factura y vigencia se editan como datos. Las demás condiciones salen en el mismo bloque, cada una con su título. {meses} y {igv} se reemplazan al imprimir.',
          'Propuesta: revise el documento. Descargar PDF genera un archivo liviano, con texto nítido, sin usar la ventana de impresión del equipo.',
          'Emitir cierra la propuesta y guarda una versión con quién la emitió y los totales. Reabrir y anular también quedan en ese historial. Para corregir un monto hay que reabrirla.',
        ],
        tips: [
          'La lista muestra laboral, operativo, administrativo, utilidad y el total sin IGV, igual que la lista de facturación. Exportar Excel descarga esa relación, más las columnas de seguimiento, con la búsqueda y los filtros que estén elegidos. Los montos quedan como números y la última fila suma el total.',
          'El Cotizador está disponible para Administrador, Super Administrador y el rol Comercial.',
          'Si la pantalla pide la migración de propuestas, ejecute migrations/MIGRATION_COMMERCIAL_QUOTES.sql en Supabase. Para el historial de versiones, ejecute migrations/MIGRATION_COMMERCIAL_QUOTE_VERSIONS.sql. Para el seguimiento por columnas, ejecute migrations/MIGRATION_COMMERCIAL_QUOTE_TRACKING.sql. Para crear usuarios Comercial, ejecute migrations/MIGRATION_COMMERCIAL_ROLE.sql.',
        ],
      },
      {
        heading: 'Seguimiento en la lista',
        body: 'La lista puede crecer con columnas del equipo, aparte del cálculo. Sirven para anotar la etapa, un responsable, una probabilidad o cualquier dato de seguimiento. No entran en el PDF ni cambian los montos, y se pueden editar con la propuesta emitida o anulada.',
        steps: [
          'Columnas abre el panel para crear una columna de texto, número o categoría.',
          'En una categoría escriba las opciones y elija el color de cada una. Las columnas quedan al extremo derecho de la tabla y ocupan todo el ancho disponible. Arrastre el encabezado para cambiarlas de lugar.',
          'Anote el valor en la fila de la lista. Esas columnas no se repiten al abrir la propuesta, para dejar sitio a la tabla de cálculos.',
          'Cada categoría se puede filtrar, también las filas sin dato. La búsqueda incluye lo anotado.',
          'Reutilizar arma otra propuesta con los mismos puestos, costos y bitácoras de sustento. El seguimiento de la lista no se copia.',
        ],
        tips: [
          'Quitar una columna la saca de la lista. Si vuelve a crearla, los datos anteriores no regresan.',
          'El tipo de una columna queda fijo. Para usar otro, cree una columna nueva.',
          'Si la pantalla pide la migración de seguimiento, ejecute migrations/MIGRATION_COMMERCIAL_QUOTE_TRACKING.sql en Supabase.',
        ],
      },
    ],
  },
];

export function resolveHelpTopicId(
  currentView: string,
  selectedUnitId: string | null
): HelpTopic['id'] {
  if (currentView === 'units' && selectedUnitId) return 'unit-detail';
  const match = HELP_TOPICS.find((t) => t.id === currentView);
  return match ? match.id : 'overview';
}

export function getHelpTopic(id: HelpTopic['id']): HelpTopic {
  return HELP_TOPICS.find((t) => t.id === id) ?? HELP_TOPICS[0];
}
