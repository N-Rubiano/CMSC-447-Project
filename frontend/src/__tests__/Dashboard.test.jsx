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

  it('displays assigned company and person without showing false Unassigned labels', () => {
    const punches = [
      {
        id: 'pin-co-only',
        item_number: 101,
        title: 'Testing',
        room_location: 'Dont know',
        discipline: 'electrical',
        priority: 'High',
        status: 'Open',
        assigned_to_company: 'Metro Plumbing',
        due_date: '2026-12-15',
      },
      {
        id: 'pin-person-and-co',
        item_number: 102,
        title: 'Breaker Labeling',
        room_location: 'Rom 202',
        discipline: 'electrical',
        priority: 'High',
        status: 'Open',
        assigned_to_name: 'Marcus Vance',
        assigned_subcontractor_name: 'Mechanical Partners Inc (HVAC & Plumbing)',
        due_date: '2026-12-18',
      },
      {
        id: 'pin-truly-unassigned',
        item_number: 103,
        title: 'Unassigned Check',
        room_location: 'Corridor',
        discipline: 'architectural',
        priority: 'Low',
        status: 'Open',
        due_date: '2026-12-20',
      },
    ];

    render(<Dashboard project={baseProps.project} punchItems={punches} />);

    // Metro Plumbing (company-only pin) renders Metro Plumbing cleanly, never false Unassigned
    expect(screen.getByText('Metro Plumbing')).toBeInTheDocument();
    expect(screen.getByText('Marcus Vance')).toBeInTheDocument();
    expect(screen.getByText('Mechanical Partners Inc (HVAC & Plumbing)')).toBeInTheDocument();

    // Only the truly unassigned item (#103) shows Unassigned
    expect(screen.getAllByText('Unassigned')).toHaveLength(1);
    expect(screen.queryByText('Trade Partner')).not.toBeInTheDocument();

    // Filtering by person name or company name matches properly
    const filterInput = screen.getByPlaceholderText(/Filter by title, trade, assignee/i);
    fireEvent.change(filterInput, { target: { value: 'Metro Plumbing' } });
    expect(screen.getByText('Testing')).toBeInTheDocument();
    expect(screen.queryByText('Breaker Labeling')).not.toBeInTheDocument();
  });
});
