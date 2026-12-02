import { createRoot } from 'react-dom/client';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import AdminWorkspace from './AdminWorkspace';
import D1ReferralWorkspace from './D1ReferralWorkspace';
import '../../../styles/pose-portal.css';
import '../admin.scss';
import '../admin-surfaces.scss';
import '../../../styles/admin-theme.scss';
import '../admin-lightning-surfaces.scss';
import './d1-demo.scss';

createRoot(document.getElementById('root')!).render(
  <MemoryRouter initialEntries={['/admin/academy-referrals']}>
    <AdminWorkspace ready preview referralsEnabled uid="demo" email="Demo tester" onSignOut={() => location.reload()}>
      <aside className="demo-notice"><span><strong>Interactive demo</strong> · Fictional athletes. Changes reset when you reload.</span><button className="demo-text-button" onClick={() => location.reload()}>Reset demo</button></aside>
      <Routes><Route path="/admin/academy-referrals/*" element={<D1ReferralWorkspace />} /></Routes>
    </AdminWorkspace>
  </MemoryRouter>
);
