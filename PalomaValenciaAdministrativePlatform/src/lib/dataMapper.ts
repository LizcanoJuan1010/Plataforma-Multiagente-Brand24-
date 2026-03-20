import { PoliticalRecord } from './dataService';

// Define the standard structure for any political record regardless of its origin sheet
export interface NormalizedPoliticalRecord {
  record_id: string; // Stable UUID or generated ID
  module: string; // 'Senado', 'Cámara', 'Diputados', 'Concejales', 'Ediles'
  name: string;
  department: string;
  party: string;
  status: string; // 'Electo', 'No Electo', 'Actual'
  votes: string;
  numericVotes: number; // For sorting and metrics
  photoUrl: string;
  socials: {
    facebook: string;
    x: string;
    instagram: string;
  };
  contact: {
    phone: string;
    email: string;
  };
  review: string;
  hasNetwork: boolean; // Computed metric
  hasContact: boolean; // Computed metric
  hasReview: boolean; // Computed metric
  marks?: {
    electo?: boolean;
    noElecto?: boolean;
    actual?: boolean;
  };
}

// Helper to safely get string from row array
const getCol = (row: any[], index: number) => row[index] ? String(row[index]).trim() : '';

// Mapper for Structure A (Senado, Cámara)
export function mapStructureA(row: any[], role: string): NormalizedPoliticalRecord | null {
  if (!row[3]) return null; // Skip if no name

  // Structure A: ID_REGISTRO?, DEPARTAMENTO, FOTO, NOMBRE, PARTIDO, VOTOS, BLANCO, ELECTO, NO ELECTO, ACTUAL, FACEBOOK, X, INSTAGRAM, TELEFONO, EMAIL?, RESENA
  // Let's adapt based on the dataService we saw
  
  let status = getCol(row, 7); // ESTADO explicit column if exists
  if (!status) {
    if (getCol(row, 8).toUpperCase() === 'X') status = 'Electo';
    else if (getCol(row, 9).toUpperCase() === 'X') status = 'No Electo';
    else if (getCol(row, 10).toUpperCase() === 'X') status = 'Actual';
  }

  const name = getCol(row, 3);
  const department = getCol(row, 1);
  const rawVotes = getCol(row, 5);
  const numericVotes = parseInt(rawVotes.replace(/\\D/g, ''), 10) || 0;
  
  const id = getCol(row, 0) || `${role}_${name}_${department}`.replace(/\\s+/g, '_').toLowerCase();

  const facebook = getCol(row, 11);
  const x = getCol(row, 12);
  const instagram = getCol(row, 13);
  const phone = getCol(row, 14);
  const email = getCol(row, 15); // Assuming email is here now, or just empty
  const review = getCol(row, 16); // Assuming review is shifted

  return {
    record_id: id,
    module: role === 'CAMARA' ? 'Cámara' : 'Senado',
    name,
    department,
    party: getCol(row, 4),
    status: status || 'Pendiente',
    votes: rawVotes,
    numericVotes,
    photoUrl: getCol(row, 2),
    socials: { facebook, x, instagram },
    contact: { phone, email },
    review,
    hasNetwork: !!(facebook || x || instagram),
    hasContact: !!(phone || email),
    hasReview: !!review,
    marks: {
      electo: getCol(row, 8).toUpperCase() === 'X',
      noElecto: getCol(row, 9).toUpperCase() === 'X',
      actual: getCol(row, 10).toUpperCase() === 'X',
    }
  };
}

// Mapper for Structure B (Concejales, Ediles, Diputados)
export function mapStructureB(row: any[], role: string): NormalizedPoliticalRecord | null {
  if (!row[2]) return null; // Skip if no name

  // Structure B depends on the actual sheet format observed
  const name = getCol(row, 2);
  const department = getCol(row, 1);
  const rawVotes = getCol(row, 4);
  const numericVotes = parseInt(rawVotes.replace(/\\D/g, ''), 10) || 0;
  
  const id = getCol(row, 0) || `${role}_${name}_${department}`.replace(/\\s+/g, '_').toLowerCase();

  const facebook = getCol(row, 5);
  const x = getCol(row, 6);
  const instagram = getCol(row, 7);
  const phone = getCol(row, 8);
  const email = getCol(row, 9);
  
  return {
    record_id: id,
    module: role.charAt(0).toUpperCase() + role.slice(1).toLowerCase(),
    name,
    department,
    party: getCol(row, 3),
    status: 'Actual', // Default for these local roles unless specified in a new column
    votes: rawVotes,
    numericVotes,
    photoUrl: '', // Usually not present in B
    socials: { facebook, x, instagram },
    contact: { phone, email },
    review: '', 
    hasNetwork: !!(facebook || x || instagram),
    hasContact: !!(phone || email),
    hasReview: false,
  };
}
