import React from 'react';
import type { Order } from './App';

interface Props {
  orders: Order[];
  selectedStatus: 'all' | 'received' | 'in_cleaning' | 'ready' | 'delivered';
}

const statusLabel: Record<string, string> = {
  received: 'Received',
  in_cleaning: 'In Cleaning',
  ready: 'Ready for Pickup',
  delivered: 'Delivered',
};

// Styling helpers for statuses
const statusColors: Record<string, { bg: string; text: string }> = {
  received: { bg: '#eff6ff', text: '#2563eb' },
  in_cleaning: { bg: '#fef3c7', text: '#d97706' },
  ready: { bg: '#ecfdf5', text: '#059669' },
  delivered: { bg: '#f3f4f6', text: '#4b5563' },
};

export const OrdersList: React.FC<Props> = ({ orders, selectedStatus }) => {
  if (orders.length === 0) {
    return <p style={{ color: '#64748b', fontSize: '1.1rem', textAlign: 'center', marginTop: '2rem' }}>No active orders.</p>;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {orders.map((order) => {
        const visibleGarments = selectedStatus === 'all'
          ? order.garments
          : order.garments.filter((g) => g.status === selectedStatus);

        return (
          <div
            key={order.id}
            style={{
              backgroundColor: '#ffffff',
              border: '1px solid #e2e8f0',
              borderRadius: '12px',
              padding: '1.5rem',
              boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.05), 0 2px 4px -1px rgba(0, 0, 0, 0.02)',
              transition: 'transform 0.2s, box-shadow 0.2s',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
              <strong style={{ fontSize: '1.2rem', color: '#1e293b', fontWeight: 700 }}>{order.id}</strong>
              <span style={{ fontSize: '1.1rem', fontWeight: 600, color: '#475569' }}>{order.customerName}</span>
            </div>
            <div style={{ fontSize: '0.875rem', color: '#94a3b8', marginBottom: '1rem' }}>
              Created: {new Date(order.createdAt).toLocaleString()}
            </div>
            
            {visibleGarments.length === 0 ? (
              <p style={{ color: '#94a3b8', fontStyle: 'italic', margin: '0.5rem 0', fontSize: '0.95rem' }}>
                No garments match the selected status.
              </p>
            ) : (
              <ul style={{ paddingLeft: '1.25rem', margin: 0, display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                {visibleGarments.map((g) => {
                  const colors = statusColors[g.status] || { bg: '#f1f5f9', text: '#475569' };
                  return (
                    <li key={g.id} style={{ color: '#334155', fontSize: '1rem' }}>
                      <span style={{ fontWeight: 500 }}>{g.description}</span>
                      {' '}-{' '}
                      <span
                        style={{
                          display: 'inline-block',
                          padding: '0.125rem 0.5rem',
                          borderRadius: '6px',
                          fontSize: '0.75rem',
                          fontWeight: 600,
                          textTransform: 'uppercase',
                          letterSpacing: '0.05em',
                          backgroundColor: colors.bg,
                          color: colors.text,
                          marginLeft: '0.25rem'
                        }}
                      >
                        {statusLabel[g.status] ?? g.status}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        );
      })}
    </div>
  );
};
