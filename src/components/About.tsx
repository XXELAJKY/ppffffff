import qr from '../assets/bmc-qr.png';
import { Modal } from './Dialogs';
import { openLink } from '../platform';
import { checkForUpdates, useUpdateState } from '../updater';

const go = (url: string) => (e: { preventDefault: () => void }) => {
  e.preventDefault();
  void openLink(url).catch(() => {});
};

export const APP_VERSION = __APP_VERSION__;
const BMC = 'https://www.buymeacoffee.com/viaimagia.com';

export function AboutDialog(props: { onClose: () => void; onLicenses?: () => void; onInstall?: () => void }) {
  const upd = useUpdateState();
  const msg =
    upd.k === 'checking' ? 'Hľadá sa nová verzia…'
    : upd.k === 'none' ? 'Máte najnovšiu verziu.'
    : upd.k === 'downloading' ? `Sťahuje sa verzia ${upd.version}${upd.pct !== null ? ` (${upd.pct} %)` : '…'}`
    : upd.k === 'ready' ? `Verzia ${upd.version} je stiahnutá a pripravená.`
    : upd.k === 'installing' ? `Inštaluje sa verzia ${upd.version}…`
    : upd.k === 'error' ? upd.msg
    : 'Program kontroluje nové verzie automaticky.';
  return (
    <Modal title="O programe" onClose={props.onClose} footer={<button className="btn pri" onClick={props.onClose}>Zavrieť</button>}>
      <div className="about">
        <div className="ab-head">
          <div className="ab-logo">Via.<span>Imagia</span></div>
          <div className="ab-name">PDF Editor</div>
          <div className="ab-ver">Verzia {APP_VERSION}</div>
          <div className={'ab-upd' + (upd.k === 'error' ? ' bad' : '')}>
            <span>{msg}</span>
            {upd.k === 'ready' ? (
              <button className="btn pri" onClick={props.onInstall}>Nainštalovať a reštartovať</button>
            ) : (
              <button className="btn" disabled={upd.k === 'checking' || upd.k === 'downloading' || upd.k === 'installing'} onClick={() => void checkForUpdates(true)}>
                Skontrolovať aktualizácie
              </button>
            )}
          </div>
        </div>
        <p className="ab-desc">Prehliadač a editor PDF pre Windows a macOS. Všetko sa spracúva lokálne na vašom počítači, dokumenty nikam neodchádzajú.</p>
        <dl className="ab-credits">
          <dt>Autor</dt>
          <dd><a href="https://viaimagia.com" onClick={go('https://viaimagia.com')}>VIAIMAGIA.COM</a></dd>
          <dt>Vývoj</dt>
          <dd>Naprogramované s pomocou <b>Claude AI</b> (Anthropic)</dd>
        </dl>
        <div className="ab-coffee">
          <img src={qr} alt="QR kód Buy Me a Coffee" width={132} height={132} />
          <div>
            <div className="ab-ct">Páči sa vám program?</div>
            <p>Podporte jeho ďalší vývoj kávou. Naskenujte QR kód mobilom alebo otvorte odkaz.</p>
            <a className="btn ab-bmc" href={BMC} onClick={go(BMC)}>☕ Buy me a coffee</a>
          </div>
        </div>
        <p className="ab-foot">© {new Date().getFullYear()} VIAIMAGIA.COM · Použité knižnice tretích strán a ich licencie sú v súbore THIRD-PARTY-NOTICES.md.</p>
      </div>
    </Modal>
  );
}
