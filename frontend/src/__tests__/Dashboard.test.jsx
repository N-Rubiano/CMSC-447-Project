import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import Dashboard from '../components/Dashboard';

const mockExportProjectDeliverable = vi.fn().mockResolvedValue('UMBC-2026_item-102.pdf');

vi.mock('../services/api', () => ({
  api: {
    exportProjectDeliverable: (...args) => mockExportProjectDeliverable(...args),
  },
}));

describe('Dashboard Row Export', () => {
  const samplePunches = [
    {
      id: 'pin-102',
      item_number: 102,
      title: 'Testing',
      room: 'Gate 1',
      trade: 'HVAC & Plumbing',
      priority: 'High',
      status: 'Open',
      assigned_to_company: 'Mechanical Partners Inc',
      due_date: '—',
    },
  ];

  const baseProps = {
    project: { id: 'proj-1', name: 'UMBC Campus', code: 'UMBC-2026' },
    punchItems: samplePunches,
    onSelectPunch: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('hides row export controls when onExportProject is omitted', () => {
    render(<Dashboard {...baseProps} />);
    expect(screen.queryByRole('button', { name: /Export #102/i })).not.toBeInTheDocument();
  });

  it('opens PDF/CSV choice menu without triggering row selection and exports PDF or CSV', async () => {
    render(<Dashboard {...baseProps} onExportProject={vi.fn()} />);

    const exportBtn = screen.getByRole('button', { name: /Export #102/i });
    fireEvent.click(exportBtn);

    expect(baseProps.onSelectPunch).not.toHaveBeenCalled();
    expect(screen.getByRole('menu', { name: /Export #102 format/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('menuitem', { name: /Summary Report/i }));
    await waitFor(() => {
      expect(mockExportProjectDeliverable).toHaveBeenCalledWith({
        projectId: 'proj-1',
        projectCode: 'UMBC-2026',
        format: 'punch-report',
        pinId: 'pin-102',
        itemNumber: 102,
      });
    });

    fireEvent.click(screen.getByRole('button', { name: /Export #102/i }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Raw Data/i }));
    await waitFor(() => {
      expect(mockExportProjectDeliverable).toHaveBeenCalledWith({
        projectId: 'proj-1',
        projectCode: 'UMBC-2026',
        format: 'csv',
        pinId: 'pin-102',
        itemNumber: 102,
      });
    });
  });
});
