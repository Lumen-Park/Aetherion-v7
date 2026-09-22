import React from 'react';
import { createRoot } from 'react-dom/client';
import BootScreen from '../src/components/BootScreen';
import '../src/index.css';
createRoot(document.getElementById('root')).render(<BootScreen label="Loading experience · design preview" />);
