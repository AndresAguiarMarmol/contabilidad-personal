# Spec 055 — Ocultación de Numeración en Plan de Cuentas y Pantalla Splash "ContaPro" Tricolor

## 1. Contexto y Objetivos
1. **Ocultación de Numeración en Plan de Cuentas:** El usuario solicita que en todos los displays y visualizaciones del Plan de Cuentas se elimine la exposición de números/códigos contables (como `1.1.01`, `5.1.01`, `CLASE 1:`, etc.), permitiendo una experiencia limpia, accesible y centrada en los nombres de las cuentas, manteniendo la estructura jerárquica de forma visual (con sangrías y símbolos de árbol `↳`).
2. **Pantalla de Inicio Splash "ContaPro" Tricolor:** Al iniciar la aplicación y durante su carga, antes de mostrar el contenido o el login, se debe presentar una pantalla centrada con la palabra **"ContaPro"** en letras grandes con los colores **Amarillo, Azul y Rojo**, proporcionando una bienvenida visual de alta calidad antes de pasar fluidamente a la aplicación.

---

## 2. Requerimientos Funcionales (Formato EARS)

### Ocultación de Numeración del Plan de Cuentas
- **RF-1 (Tabla del Plan de Cuentas):** En la vista del Plan de Cuentas (`renderChartOfAccounts`), la tabla principal NO DEBE mostrar la columna "Código" ni en cabecera `<th>` ni en las celdas `<td>` de cada fila. Las subcuentas deben identificarse visualmente mediante indentación (`pl-8`) y el glifo `↳` con el badge `Subcuenta`.
- **RF-2 (Tarjetas KPI y Filtros):** Los indicadores KPI superiores y el selector de filtro por grupo DEBEN mostrar únicamente los nombres de los rubros (`Activos`, `Pasivos`, `Patrimonio`, `Ingresos`, `Gastos`) sin números correlativos (`1.`, `2.`, etc.) ni denominaciones con prefijos de número (`CLASE 1:`).
- **RF-3 (Encabezados de Clase):** En cada tarjeta de grupo, el encabezado DEBE mostrar directamente el nombre del grupo (`ACTIVOS`, `PASIVOS`, etc.) omitiendo el círculo con número (`1..5`) y el texto de clase numérica.
- **RF-4 (Modal de Cuenta Contable):** En `openPlanAccountModal`, el título, los selectores de cuenta base y las clases no deben exponer códigos numéricos. El campo de código se gestiona de forma transparente en segundo plano sin forzar al usuario a ingresar números.
- **RF-5 (Reportes y Configuración):** En las filas de Balance General y Estado de Resultados, los códigos numéricos quedan ocultos, mostrando los nombres de las cuentas contables. En Configuración, el badge del plan se actualiza sin numeración.

### Pantalla de Inicio Splash "ContaPro" Tricolor
- **RF-6 (Splash Screen Inicial):** El sistema DEBE renderizar en `index.html` un contenedor de splash `#app-splash-screen` con posición `fixed inset-0 z-[9999] bg-slate-950 flex flex-col items-center justify-center`.
- **RF-7 (Tipografía y Colores Amarillo, Azul y Rojo):** El contenedor DEBE mostrar la palabra **ContaPro** en letras grandes y prominentes (mínimo `text-6xl sm:text-7xl`) con los tres colores claramente definidos:
  - Amarillo: `#FACC15` / `text-yellow-400` ("Con")
  - Azul: `#2563EB` / `text-blue-600` ("ta")
  - Rojo: `#DC2626` / `text-red-600` ("Pro")
  Acompañado de una barra decorativa tricolor y texto de carga sutil.
- **RF-8 (Transición Suave):** Al culminar la inicialización en `startApp()`, el splash DEBE realizar una transición de desvanecimiento suave (`opacity-0` durante 500ms) antes de removerse (`hidden`), revelando la pantalla correspondiente (acceso protegido o contenedor de la app).

---

## 3. Criterios de Aceptación
1. 100% de las pruebas preexistentes y nuevas pruebas de Spec 055 aprobadas sin regresiones.
2. La vista de Plan de Cuentas no presenta números o códigos contables en sus tablas ni encabezados.
3. Al refrescar la aplicación, se despliega primero la pantalla centrada con "ContaPro" en Amarillo, Azul y Rojo antes de mostrar la interfaz.
