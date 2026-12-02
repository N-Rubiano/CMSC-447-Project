import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import ExportModal from '../components/ExportModal';

const mockExportProjectDeliverable = vi.fn().mockResolvedValue('UMBC-2026_Punch_List.csv');

vi.mock('../services/api', () => ({
  getToken: vi.fn().mockResolvedValue('test-jwt-token'),
  api: {
    exportProjectDeliverable: (...args) => mockExportProjectDeliverable(...args),
  },
}));

describe('ExportModal Component', () => {
  const defaultProps = {
    project: { id: 'proj-1', name: 'UMBC Campus', code: 'UMBC-2026' },
    sheets: [{ id: 'sheet-1', sheet_number: 'A-101', name: 'First Floor' }],
    onClose: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders only PDF and CSV export options', () => {
    render(<ExportModal {...defaultProps} />);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('PDF')).toBeInTheDocument();
    expect(screen.getByText('CSV')).toBeInTheDocument();
    expect(screen.queryByText(/Excel/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Annotated/i)).not.toBeInTheDocument();
  });

  it('switches CTA label when CSV is selected', () => {
    render(<ExportModal {...defaultProps} />);
    fireEvent.click(screen.getByText('CSV'));
    expect(screen.getByRole('button', { name: /Download \.csv/i })).toBeInTheDocument();
  });

  it('defaults to current floor/sheet and passes sheetId to exportProjectDeliverable', async () => {
    render(<ExportModal {...defaultProps} />);
    fireEvent.click(screen.getByText('CSV'));
    fireEvent.click(screen.getByRole('button', { name: /Download \.csv/i }));

    await waitFor(() => {
      expect(mockExportProjectDeliverable).toHaveBeenCalledWith({
        projectId: 'proj-1',
        projectCode: 'UMBC-2026',
        format: 'csv',
        sheetId: 'sheet-1',
      });
    });
  });
});
