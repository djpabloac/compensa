# Compensa

**Compara propuestas laborales en Perú con números reales, no con sueldos brutos engañosos.**

Aplicación web pública: [compensa-steel.vercel.app](https://compensa-steel.vercel.app) · Versión actual: `v1.0.0`

## Propósito

Al evaluar un cambio de trabajo en Perú, comparar solo el monto bruto mensual suele llevar a decisiones distorsionadas: una oferta en planilla MYPE, en Régimen General o por Recibos por Honorarios (RXH) con el mismo bruto produce un ingreso disponible muy distinto cuando se suman gratificaciones, bonificación extraordinaria, CTS, descuentos de pensión, Impuesto a la Renta y los costos reales de aceptar el puesto.

**Compensa** existe para hacer visible cuánto dinero te queda libre realmente —en equivalente mensual o total anual— integrando en un solo lugar:

- **Regímenes laborales en Perú:** Régimen General, Pequeña Empresa MYPE, Microempresa MYPE y Recibos por Honorarios (4ta categoría), con sus reglas de gratificación, CTS y vacaciones.
- **Descuentos y parámetros tributarios editables:** AFP (flujo y saldo con tope RMA), ONP, asignación familiar, copago EPS, Impuesto a la Renta de 5ta y 4ta categoría por tramos UIT, y bonos o ajustes adicionales.
- **Costos ocultos y costo de espera:** gastos asociados al puesto (movilidad, alimentación, equipos, etc.) con fórmulas auditables y estimación del costo de oportunidad por meses de espera o transición.
- **Respaldo para decidir:** reportes autocontenidos en PDF y HTML interactivo, además de respaldo manual en JSON.

## Privacidad y transparencia

Compensa fue diseñada bajo el principio de **cero servidor y cero telemetría**:

- **Todo ocurre en tu navegador:** los cálculos y las exportaciones se ejecutan localmente en cliente. No existe backend, base de datos, cuentas de usuario, cookies ni analítica.
- **Almacenamiento local verificable:** tus escenarios se guardan únicamente en el `localStorage` de tu navegador tras realizar cambios, y puedes eliminarlos por completo desde la propia aplicación (recomendado si usas un equipo compartido).
- **Bloqueo técnico de tráfico saliente:** la versión publicada aplica `Content-Security-Policy` con `connect-src 'none'`, impidiendo desde el navegador cualquier envío de datos a terceros.
- **Código abierto auditable:** cualquiera puede inspeccionar el código fuente para confirmar que las cifras ingresadas nunca salen del dispositivo.

## Carácter referencial

Compensa es una herramienta de simulación referencial basada en los datos ingresados por el usuario y parámetros generales editables. No constituye asesoría legal, laboral, contable, tributaria ni financiera, ni reemplaza la boleta real ni la liquidación ante SUNAT. La decisión laboral final corresponde siempre a la persona.

## Licencia

Distribuido bajo la [Licencia MIT](./LICENSE). Eres libre de usar, estudiar, modificar y redistribuir el proyecto manteniendo el aviso de copyright y la exención de responsabilidad.
