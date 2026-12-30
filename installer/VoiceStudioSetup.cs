// Voice Studio AZ — installer / activator for Chrome & Microsoft Edge.
// Compiled by installer\build_setup.ps1 with placeholders replaced:
//   @EXT_ID@, @UPDATE_URL@, @VERSION@
// What it does: writes the Chrome/Edge "ExtensionSettings" policy so the browser
// automatically installs Voice Studio AZ from the GitHub-hosted signed CRX,
// force-pins its toolbar icon and keeps it updated.
using System;
using System.Drawing;
using System.Text;
using System.Windows.Forms;
using Microsoft.Win32;

namespace VoiceStudioAZ
{
    static class Program
    {
        public const string ExtId = "@EXT_ID@";
        public const string UpdateUrl = "@UPDATE_URL@";
        public const string Version = "@VERSION@";

        static readonly string[] Browsers = new string[] { "Google\\Chrome", "Microsoft\\Edge" };
        static readonly string[] BrowserNames = new string[] { "Google Chrome", "Microsoft Edge" };

        static string PolicyPath(string browser)
        {
            return "SOFTWARE\\Policies\\" + browser + "\\ExtensionSettings\\" + ExtId;
        }

        static void WritePolicy(string browser, RegistryView view)
        {
            using (RegistryKey baseKey = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, view))
            using (RegistryKey key = baseKey.CreateSubKey(PolicyPath(browser)))
            {
                if (key == null) throw new Exception("Registry açarı yaradıla bilmədi: " + PolicyPath(browser));
                key.SetValue("installation_mode", "force_installed", RegistryValueKind.String);
                key.SetValue("update_url", UpdateUrl, RegistryValueKind.String);
                // boolean policies are DWORDs in the registry (0/1)
                key.SetValue("override_update_url", 1, RegistryValueKind.DWord);
                key.SetValue("toolbar_pin", "force_pinned", RegistryValueKind.String);
            }
        }

        static bool VerifyDword(string browser, string name, int expected, RegistryView view)
        {
            try
            {
                using (RegistryKey baseKey = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, view))
                using (RegistryKey key = baseKey.OpenSubKey(PolicyPath(browser)))
                {
                    if (key == null) return false;
                    object v = key.GetValue(name);
                    return v != null && Convert.ToInt64(v) == expected;
                }
            }
            catch (Exception) { return false; }
        }

        static bool VerifyPolicy(string browser, string name, string expected, RegistryView view)
        {
            try
            {
                using (RegistryKey baseKey = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, view))
                using (RegistryKey key = baseKey.OpenSubKey(PolicyPath(browser)))
                {
                    if (key == null) return false;
                    object v = key.GetValue(name);
                    return v != null && String.Equals(Convert.ToString(v), expected, StringComparison.OrdinalIgnoreCase);
                }
            }
            catch (Exception) { return false; }
        }

        static void DeletePolicy(string browser, RegistryView view)
        {
            try
            {
                string parentPath = "SOFTWARE\\Policies\\" + browser + "\\ExtensionSettings";
                using (RegistryKey baseKey = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, view))
                using (RegistryKey parent = baseKey.OpenSubKey(parentPath, true))
                {
                    if (parent == null) return;
                    // only remove our own extension key, leave other policies untouched
                    parent.DeleteSubKeyTree(ExtId, false);
                }
            }
            catch (Exception) { }
        }

        [STAThread]
        static int Main(string[] args)
        {
            bool silentUninstall = args != null && Array.IndexOf(args, "--uninstall") >= 0;
            if (silentUninstall)
            {
                foreach (string b in Browsers)
                {
                    DeletePolicy(b, RegistryView.Registry64);
                    DeletePolicy(b, RegistryView.Registry32);
                }
                return 0;
            }
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new SetupForm());
            return 0;
        }

        public static bool InstallAll(Action<string> log)
        {
            bool allOk = true;
            for (int i = 0; i < Browsers.Length; i++)
            {
                string browser = Browsers[i];
                string name = BrowserNames[i];
                try
                {
                    WritePolicy(browser, RegistryView.Registry64);
                    try { WritePolicy(browser, RegistryView.Registry32); } catch (Exception) { }
                    bool ok = VerifyPolicy(browser, "installation_mode", "force_installed", RegistryView.Registry64)
                              && VerifyPolicy(browser, "update_url", UpdateUrl, RegistryView.Registry64)
                              && VerifyDword(browser, "override_update_url", 1, RegistryView.Registry64)
                              && VerifyPolicy(browser, "toolbar_pin", "force_pinned", RegistryView.Registry64);
                    if (ok) log(name + ": ✓ avtomatik quraşdırma və panel ikonu aktivləşdirildi");
                    else { log(name + ": ✗ siyasət yoxlanışı uğursuz oldu"); allOk = false; }
                }
                catch (Exception ex)
                {
                    log(name + ": ✗ " + ex.Message);
                    allOk = false;
                }
            }
            return allOk;
        }

        public static void UninstallAll(Action<string> log)
        {
            for (int i = 0; i < Browsers.Length; i++)
            {
                string browser = Browsers[i];
                string name = BrowserNames[i];
                DeletePolicy(browser, RegistryView.Registry64);
                DeletePolicy(browser, RegistryView.Registry32);
                bool still = VerifyPolicy(browser, "installation_mode", "force_installed", RegistryView.Registry64);
                log(name + (still ? ": ✗ silinmədi (administrator hüququ lazımdır)" : ": ✓ siyasət silindi"));
            }
        }
    }

    public class SetupForm : Form
    {
        Button btnInstall;
        Button btnRemove;
        Button btnClose;
        TextBox logBox;
        Label statusLabel;

        public SetupForm()
        {
            Text = "Voice Studio AZ — Quraşdırma " + ProgramVersion;
            StartPosition = FormStartPosition.CenterScreen;
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            MinimizeBox = true;
            ClientSize = new Size(620, 492);
            BackColor = Color.FromArgb(15, 17, 32);
            ForeColor = Color.FromArgb(238, 240, 248);
            Font = new Font("Segoe UI", 9.5f, FontStyle.Regular, GraphicsUnit.Point);

            Panel header = new Panel();
            header.Dock = DockStyle.Top;
            header.Height = 86;
            header.BackColor = Color.FromArgb(33, 36, 66);
            this.Controls.Add(header);

            Label title = new Label();
            title.Text = "Voice Studio AZ";
            title.Font = new Font("Segoe UI", 19f, FontStyle.Bold, GraphicsUnit.Point);
            title.ForeColor = Color.White;
            title.AutoSize = true;
            title.Location = new Point(22, 14);
            header.Controls.Add(title);

            Label sub = new Label();
            sub.Text = "YouTube → Azərbaycanca dublaj · Quraşdırma proqramı (Setup) · v" + ProgramVersion;
            sub.Font = new Font("Segoe UI", 9.5f, FontStyle.Regular, GraphicsUnit.Point);
            sub.ForeColor = Color.FromArgb(165, 180, 252);
            sub.AutoSize = true;
            sub.Location = new Point(25, 54);
            header.Controls.Add(sub);

            Label info = new Label();
            info.Text = "Bu proqram genişlənməni Google Chrome və Microsoft Edge brauzerlərinə avtomatik əlavə edir,\n"
                + "üzən panel ikonunu aktivləşdirir və yeniləmələri avtomatik qoşur. Heç bir fayl əl ilə yükləmək lazım deyil.";
            info.AutoSize = false;
            info.Location = new Point(24, 102);
            info.Size = new Size(572, 46);
            info.ForeColor = Color.FromArgb(203, 213, 225);
            this.Controls.Add(info);

            statusLabel = new Label();
            statusLabel.Text = "Status: hazırlanır…";
            statusLabel.AutoSize = false;
            statusLabel.Location = new Point(24, 152);
            statusLabel.Size = new Size(572, 22);
            statusLabel.ForeColor = Color.FromArgb(165, 180, 252);
            statusLabel.Font = new Font("Segoe UI", 9.5f, FontStyle.Bold, GraphicsUnit.Point);
            this.Controls.Add(statusLabel);

            logBox = new TextBox();
            logBox.Multiline = true;
            logBox.ReadOnly = true;
            logBox.ScrollBars = ScrollBars.Vertical;
            logBox.Location = new Point(24, 180);
            logBox.Size = new Size(572, 168);
            logBox.BackColor = Color.FromArgb(22, 25, 42);
            logBox.ForeColor = Color.FromArgb(226, 232, 240);
            logBox.BorderStyle = BorderStyle.FixedSingle;
            logBox.Font = new Font("Consolas", 9.5f, FontStyle.Regular, GraphicsUnit.Point);
            this.Controls.Add(logBox);

            Label note = new Label();
            note.Text = "Quraşdırma bitdikdən sonra brauzeri TAMAMİLƏ bağlayıb yenidən açın (bütün pəncərələr).\n"
                + "Chrome/Edge açılanda genişlənmə avtomatik yüklənəcək və ikonu ünvan sətrinin sağında görünəcək.\n"
                + "Əvvəllər 'Load unpacked' ilə yüklədiyiniz köhnə nüsxə varsa, chrome://extensions səhifəsindən silin.";
            note.AutoSize = false;
            note.Location = new Point(24, 356);
            note.Size = new Size(572, 62);
            note.ForeColor = Color.FromArgb(139, 148, 179);
            this.Controls.Add(note);

            btnInstall = MakeButton("Quraşdır (Chrome + Edge)", 24, 430, 232, Color.FromArgb(109, 94, 252));
            btnRemove = MakeButton("Sil", 268, 430, 92, Color.FromArgb(51, 65, 85));
            btnClose = MakeButton("Bağla", 372, 430, 224, Color.FromArgb(51, 65, 85));
            btnInstall.Click += delegate { RunInstall(); };
            btnRemove.Click += delegate { RunRemove(); };
            btnClose.Click += delegate { Close(); };
            this.Controls.Add(btnInstall);
            this.Controls.Add(btnRemove);
            this.Controls.Add(btnClose);

            this.AcceptButton = btnInstall;
            this.CancelButton = btnClose;
            this.Shown += delegate { BeginInvoke(new MethodInvoker(RunInstall)); };
        }

        static string ProgramVersion
        {
            get { return "@VERSION@"; }
        }

        Button MakeButton(string text, int x, int y, int w, Color back)
        {
            Button b = new Button();
            b.Text = text;
            b.Location = new Point(x, y);
            b.Size = new Size(w, 38);
            b.FlatStyle = FlatStyle.Flat;
            b.FlatAppearance.BorderSize = 0;
            b.BackColor = back;
            b.ForeColor = Color.White;
            b.Font = new Font("Segoe UI", 9.5f, FontStyle.Bold, GraphicsUnit.Point);
            b.Cursor = Cursors.Hand;
            return b;
        }

        void Log(string line)
        {
            logBox.AppendText("[" + DateTime.Now.ToString("HH:mm:ss") + "] " + line + Environment.NewLine);
        }

        void RunInstall()
        {
            btnInstall.Enabled = false;
            btnRemove.Enabled = false;
            logBox.Clear();
            Log("Voice Studio AZ v" + ProgramVersion + " quraşdırılır…");
            Log("Genişlənmə ID: " + Program.ExtId);
            Log("Yeniləmə mənbəyi: " + Program.UpdateUrl);
            bool ok = Program.InstallAll(delegate(string s) { Log(s); });
            if (ok)
            {
                statusLabel.Text = "Status: ✓ Quraşdırıldı — brauzeri bağlayıb yenidən açın";
                statusLabel.ForeColor = Color.FromArgb(52, 211, 153);
                Log("");
                Log("Növbəti addımlar:");
                Log("  1) Chrome və Edge-in bütün pəncərələrini bağlayın.");
                Log("  2) Brauzeri yenidən açın — genişlənmə avtomatik quraşdırılacaq (internet lazımdır).");
                Log("  3) İkon ünvan sətrinin sağında görünəcək. YouTube videosu açıb 'Dublajı başlat' düyməsini basın.");
                Log("  Qeyd: köhnə 'Load unpacked' nüsxəsini chrome://extensions səhifəsindən silin.");
            }
            else
            {
                statusLabel.Text = "Status: ✗ Quraşdırma tam alınmadı — detallara baxın";
                statusLabel.ForeColor = Color.FromArgb(248, 113, 113);
                Log("Xəta: Administrator hüquqları ilə işlədin (sağ klik → 'Run as administrator').");
            }
            btnInstall.Enabled = true;
            btnRemove.Enabled = true;
        }

        void RunRemove()
        {
            btnInstall.Enabled = false;
            btnRemove.Enabled = false;
            logBox.Clear();
            Log("Voice Studio AZ siyasəti silinir…");
            Program.UninstallAll(delegate(string s) { Log(s); });
            statusLabel.Text = "Status: silindi — brauzeri yenidən başladın";
            statusLabel.ForeColor = Color.FromArgb(251, 191, 36);
            Log("Brauzeri yenidən başladın: genişlənmə artıq avtomatik yüklənməyəcək.");
            btnInstall.Enabled = true;
            btnRemove.Enabled = true;
        }
    }
}
