# Operación: asignación de costo de envío pendiente

Los pedidos con `deliveryPending: true` se pueden recibir sin declarar que el envío sea gratuito. Un administrador autorizado puede asignar un importe no negativo desde el detalle del pedido. La operación registra importe, fecha y administrador, comprueba la revisión del pedido y solo permite una asignación mientras siga pendiente.

La asignación recalcula el total y el recargo de crédito existente. No inicia pagos, modifica productos ni crea un movimiento de cobro.

## Confirmación operativa requerida

El modelo actual solo guarda el medio de pago (`cash`, `debito`, `credito`, `transferencia`); no registra un estado de pago online aprobado, un importe efectivamente cobrado ni una referencia de transacción. Por eso el sistema no puede determinar si un pago externo ya ocurrió. Antes de asignar el costo, el operador debe verificar con el cliente cualquier pago ya realizado y acordar cómo resolver la diferencia. La advertencia aparece en el panel.

No se debe usar esta acción para alterar pedidos históricos: el endpoint exige que el envío siga pendiente y que el pedido esté pendiente o en preparación. La tarifa `0` es aceptable únicamente como decisión explícita del administrador; el sistema no la infiere del fallo de cálculo.
