using System;
using System.IO;
using System.Drawing;
using System.Diagnostics;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

internal sealed class KadrHost : Form {
    readonly WebView2 web = new WebView2();
    readonly NotifyIcon tray = new NotifyIcon();
    readonly Timer timeout = new Timer { Interval = 30000 };
    readonly Uri entry;
    readonly bool smoke, guest;
    bool fullscreen, quitting, customFrame;
    Rectangle before;
    FormWindowState previous;
    int result = 1;

    [STAThread]
    static int Main(string[] args) {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        try {
            if (args.Length < 2) return 2;
            var url = new Uri(args[0]);
            if (url.Scheme != "http" || url.Host != "127.0.0.1" || !url.AbsolutePath.StartsWith("/open/")) return 2;
            using (var app = new KadrHost(url, args[1]=="guest", args.Length>2 && args[2]=="--smoke")) {
                Application.Run(app);
                return app.result;
            }
        } catch { return 1; }
    }

    KadrHost(Uri url, bool isGuest, bool test) {
        guest=isGuest; smoke=test; entry=url;
        Text=guest ? "KADR-08    /    Guest" : "KADR-08";
        Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        BackColor=Color.FromArgb(8,8,8);
        MinimumSize=new Size(780,550);
        Rectangle screen=Screen.PrimaryScreen.WorkingArea;
        Size=new Size(Math.Min(screen.Width,1450),Math.Min(screen.Height,930));
        StartPosition=FormStartPosition.CenterScreen;
        if (smoke) { StartPosition=FormStartPosition.Manual; Location=new Point(-32000,-32000); ShowInTaskbar=false; }
        web.Dock=DockStyle.Fill;
        web.DefaultBackgroundColor=BackColor;
        Controls.Add(web);
        var menu=new ContextMenuStrip();
        menu.Items.Add("KADR-08",null,delegate { BringBack(); });
        menu.Items.Add("◀◀   Назад",null,delegate { Command("prev"); });
        menu.Items.Add("▶  /  ❚❚   Воспроизведение",null,delegate { Command("play"); });
        menu.Items.Add("▶▶   Далее",null,delegate { Command("next"); });
        menu.Items.Add("Выход",null,delegate { Close(); });
        tray.Icon=Icon;tray.Text=Text;tray.ContextMenuStrip=menu;
        tray.DoubleClick+=delegate { BringBack(); };
        Resize+=delegate {
            // Normal minimize stays on the taskbar. The tray is an extra way back.
            if (!smoke) tray.Visible=WindowState==FormWindowState.Minimized;
        };
        timeout.Tick+=delegate { Close(); };
        if (smoke) timeout.Start();
        Shown+=Initialize;
        FormClosed+=delegate { tray.Dispose(); timeout.Dispose(); web.Dispose(); };
    }

    async void Initialize(object sender, EventArgs args) {
        try {
            string root=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"KADR-08","WebView2");
            if (smoke) root=Path.Combine(Path.GetTempPath(),"kadr-test-"+Process.GetCurrentProcess().Id);
            var env=await CoreWebView2Environment.CreateAsync(null,root);
            var options=env.CreateCoreWebView2ControllerOptions();
            options.IsInPrivateModeEnabled=true;
            options.ProfileName=guest ? "Guest" : "Personal";
            await web.EnsureCoreWebView2Async(env,options);
            var core=web.CoreWebView2;
            core.Settings.AreDevToolsEnabled=false;
            core.Settings.AreDefaultContextMenusEnabled=false;
            core.Settings.AreHostObjectsAllowed=false;
            core.Settings.IsWebMessageEnabled=false;
            try {
                core.Settings.IsNonClientRegionSupportEnabled=true;
                customFrame=true;
            } catch (NotImplementedException) { /* Legacy runtime uses the system frame. */ }
            if (customFrame) {
                FormBorderStyle=FormBorderStyle.None;
                UpdateEdges();
                Resize+=delegate { UpdateEdges(); };
                core.Settings.IsWebMessageEnabled=true;
                core.WebMessageReceived+=(s,e)=>{
                    if(fullscreen || e.Source!=new Uri(entry,"/").AbsoluteUri)return;
                    string cmd;
                    try { cmd=e.TryGetWebMessageAsString(); } catch(ArgumentException) { return; }
                    if(cmd=="min") WindowState=FormWindowState.Minimized;
                    if(cmd=="max") {
                        MaximizedBounds=Screen.FromControl(this).WorkingArea;
                        WindowState=WindowState==FormWindowState.Maximized ? FormWindowState.Normal : FormWindowState.Maximized;
                    }
                    if(cmd=="close") BeginInvoke(new Action(Close));
                };
                await core.AddScriptToExecuteOnDocumentCreatedAsync("window.kadrFrame=true");
            }
            core.Settings.IsPasswordAutosaveEnabled=false;
            core.Settings.IsGeneralAutofillEnabled=false;
            core.PermissionRequested+=(s,e)=>e.State=CoreWebView2PermissionState.Deny;
            core.NavigationStarting+=(s,e)=>{
                Uri next;
                e.Cancel=!Uri.TryCreate(e.Uri,UriKind.Absolute,out next) ||
                    next.GetLeftPart(UriPartial.Authority)!=entry.GetLeftPart(UriPartial.Authority) ||
                    (next.AbsolutePath!="/" && next.AbsolutePath!=entry.AbsolutePath);
            };
            core.NewWindowRequested+=(s,e)=>{
                e.Handled=true;
                Uri target;
                if (e.IsUserInitiated && Uri.TryCreate(e.Uri,UriKind.Absolute,out target) &&
                    target.Scheme=="https" && target.UserInfo=="") {
                    try { Process.Start(new ProcessStartInfo(target.AbsoluteUri){UseShellExecute=true}); } catch {}
                }
            };
            core.ContainsFullScreenElementChanged+=delegate { Fullscreen(core.ContainsFullScreenElement); };
            core.NavigationCompleted+=async(s,e)=>{
                if (!e.IsSuccess) { Close(); return; }
                try {
                    string ok=await core.ExecuteScriptAsync("!!(document.querySelector('#play') && typeof visual==='object' && typeof SIGNAL==='object' && document.querySelector('#vaultForm').onsubmit)");
                    if(ok=="true" && smoke) {
                        await core.ExecuteScriptAsync("window.testReady=false; api('catalog').then(rows=>window.testReady=Array.isArray(rows))");
                        for(int i=0;i<60;i++) {
                            await System.Threading.Tasks.Task.Delay(100);
                            ok=await core.ExecuteScriptAsync("!!(window.testReady && SIGNAL.stats.frame>0)");
                            if(ok=="true")break;
                        }
                    }
                    if(ok=="true") result=0;
                } catch {}
                if(smoke) Close();
            };
            core.Navigate(entry.AbsoluteUri);
        } catch { Close(); }
    }

    protected override async void OnFormClosing(FormClosingEventArgs e) {
        if (!quitting && !smoke && result==0 && e.CloseReason==CloseReason.UserClosing) {
            e.Cancel=true;
            quitting=true;
            try {
                await web.ExecuteScriptAsync("account(); flush()");
                await System.Threading.Tasks.Task.Delay(160);
            } catch {}
            BeginInvoke(new Action(Close));
        }
        base.OnFormClosing(e);
    }

    void BringBack() {
        Show();
        if (WindowState==FormWindowState.Minimized) WindowState=FormWindowState.Normal;
        Activate(); tray.Visible=false;
    }

    void Fullscreen(bool full) {
        if (fullscreen==full) return;
        fullscreen=full;
        if (full) {
            previous=WindowState;
            before=previous==FormWindowState.Normal ? Bounds : RestoreBounds;
            Rectangle screen=Screen.FromControl(this).Bounds;
            WindowState=FormWindowState.Normal; FormBorderStyle=FormBorderStyle.None; Bounds=screen;
        } else {
            if(!customFrame)FormBorderStyle=FormBorderStyle.Sizable;
            Bounds=before; WindowState=previous;
        }
        UpdateEdges();
    }

    void UpdateEdges() {
        if (!customFrame)return;
        Padding=new Padding(fullscreen || WindowState!=FormWindowState.Normal ? 0 : 5);
    }

    void Command(string id) {
        if (web.CoreWebView2!=null)
            web.CoreWebView2.ExecuteScriptAsync("if(!document.querySelector('dialog[open]')) document.getElementById('"+id+"').click()");
    }

    protected override void WndProc(ref Message msg) {
        if (msg.Msg==0x84 && customFrame && !fullscreen && WindowState==FormWindowState.Normal) {
            var p=PointToClient(new Point(msg.LParam.ToInt32()));
            int x=p.X<5 ? -1 : p.X>=ClientSize.Width-5 ? 1 : 0;
            int y=p.Y<5 ? -1 : p.Y>=ClientSize.Height-5 ? 1 : 0;
            if(x!=0 || y!=0) {
                msg.Result=new IntPtr(y<0 ? (x<0?13:x>0?14:12) : y>0 ? (x<0?16:x>0?17:15) : (x<0?10:11));
                return;
            }
        }
        if (msg.Msg==0x319) {
            int cmd=(int)((msg.LParam.ToInt64()>>16)&0xfff);
            if(cmd==11 || cmd==12 || cmd==14) {
                Command(cmd==11 ? "next" : cmd==12 ? "prev" : "play");
                msg.Result=new IntPtr(1);return;
            }
        }
        base.WndProc(ref msg);
    }
}
