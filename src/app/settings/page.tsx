import { AccountSettingsControls } from '@/components/account-settings-controls';

export default function Settings() {
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">ACCOUNT &amp; PREFERENCES</div>
          <h1>Settings</h1>
          <p>Manage your reminder notifications, email address, password, product feedback, and data deletion preferences.</p>
        </div>
      </div>

      <AccountSettingsControls />
    </>
  );
}
