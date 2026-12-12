import type { OrderStatus } from './orders.model'

const nextStatus: Partial<Record<OrderStatus, OrderStatus>> = {
  pending: 'in-preparation',
  'in-preparation': 'ready',
  ready: 'delivered',
}

const previousStatus: Partial<Record<OrderStatus, OrderStatus>> = {
  'in-preparation': 'pending',
  ready: 'in-preparation',
  delivered: 'ready',
}

export const canTransitionOrderStatus = (current: OrderStatus, next: OrderStatus): boolean => {
  if (current === next) return true
  if (next === 'cancelled') return current !== 'cancelled' && current !== 'delivered'
  return nextStatus[current] === next || previousStatus[current] === next
}
