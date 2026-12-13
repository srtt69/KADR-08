using System;
using System.IO;
using System.IO.Compression;
using System.Drawing;
using System.Windows.Forms;
using System.Reflection;
using System.Diagnostics;
using Microsoft.Win32;

static class Setup {
    const string Key=@"Software\Microsoft\Windows\CurrentVersion\Uninstall\KADR-08";
    static string root=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Programs","KADR-08");
    static readonly string menu=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs),"KADR-08.lnk");
    static string app { get { return Path.Combine(root,"bin"); } }
    static string data { get { return Path.Combine(root,"data"); } }
    static string exe { get { return Path.Combine(app,"KADR-08.exe"); } }

    [STAThread]
    static int Main(string[] args) {
        Application.EnableVisualStyles();
        try {
#if REMOVE
            if (MessageBox.Show("Удалить приложение KADR-08? Музыка, профиль и копии останутся в папке\r\n"+root,
                "KADR-08",MessageBoxButtons.YesNo,MessageBoxIcon.Question)!=DialogResult.Yes) return 0;
            CheckClosed();
            RemoveProgram(app);
            if (File.Exists(menu)) File.Delete(menu);
            Registry.CurrentUser.DeleteSubKeyTree(Key,false);
            MessageBox.Show("Приложение удалено. Личные файлы сохранены.", "KADR-08");
#else
            if (args.Length==1 && args[0]=="--verify") {
                root=Path.Combine(Path.GetTempPath(),"KADR-verify-"+Guid.NewGuid().ToString("N"));
                Install(false);
                var sentinel=Path.Combine(data,"check.txt");
                File.WriteAllText(sentinel,"check");
                Install(false);
                if (!File.Exists(exe) || !File.Exists(Path.Combine(app,@"_internal\native\KadrHost.exe"))
                        || Directory.GetFiles(data,"*.mp3", SearchOption.AllDirectories).Length!=3) return 5;
                RemoveProgram(app);
                if (File.Exists(exe) || File.ReadAllText(sentinel)!="check") return 6;
                CleanPackage(root);
                return 0;
            }
            if (args.Length==1 && args[0]=="--update-installed") {
                if (!File.Exists(exe) || !Directory.Exists(data)) return 8;
                Install(true);
                return 0;
            }
            var form=new Form { Text="KADR-08   /   Установка", ClientSize=new Size(508,291),
                BackColor=Color.FromArgb(15,15,15), ForeColor=Color.White, Font=new Font("Segoe UI",10),
                FormBorderStyle=FormBorderStyle.FixedDialog, MaximizeBox=false, MinimizeBox=false,
                Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath), StartPosition=FormStartPosition.CenterScreen };
            var title=new Label {Text="KADR-08",Font=new Font("Arial",28,FontStyle.Bold),Bounds=new Rectangle(22,18,310,56)};
            var note=new Label {Text="0.6.0   /   WINDOWS  X64", TextAlign=ContentAlignment.MiddleRight,Bounds=new Rectangle(296,28,184,32)};
            var desc=new Label { Text="Для текущего пользователя  ·  Ярлык в меню «Пуск»\r\n"+root+
                    "\r\n\r\nПри обновлении личная фонотека сохраняется.",Bounds=new Rectangle(26,83,456,110) };
            var start=new CheckBox { Text="Запустить после установки",Checked=true,Bounds=new Rectangle(24,213,244,48) };
            var go=new Button {Text=File.Exists(exe)?"Обновить":"Установить",FlatStyle=FlatStyle.Flat,
                BackColor=Color.White, ForeColor=Color.Black,Bounds=new Rectangle(293,214,186,46)};
            form.Controls.AddRange(new Control[]{title,note,desc,start,go});
            go.Click+=delegate {
                go.Enabled=false;go.Text="Установка…";go.Refresh();
                try {
                    Install(true);
                    if(start.Checked)Process.Start(new ProcessStartInfo(exe){WorkingDirectory=app});
                    form.Close();
                } catch(Exception e) {
                    MessageBox.Show(e.Message,"KADR-08",MessageBoxButtons.OK,MessageBoxIcon.Warning);
                    go.Text="Повторить";go.Enabled=true;
                }
            };
            Application.Run(form);
#endif
            return 0;
        } catch(Exception e) {
            if(args.Length==0)MessageBox.Show(e.Message,"KADR-08",MessageBoxButtons.OK,MessageBoxIcon.Error);
            return 1;
        }
    }

    static void CheckClosed() {
        if (File.Exists(exe))
            using(var f=new FileStream(exe,FileMode.Open,FileAccess.Read,FileShare.None)) {}
        var session=Path.Combine(root,".kadr-session.lock");
        if(File.Exists(session))
            using(var f=new FileStream(session,FileMode.Open,FileAccess.Read,FileShare.None)) {}
    }

    static void CheckFolder(string path) {
        if((File.GetAttributes(path)&FileAttributes.ReparsePoint)!=0)
            throw new IOException("Недопустимая ссылка в папке установки.");
    }
    // Only the staged payload, or a program tree with a matching file list, may be removed.
    static void CleanPackage(string dir) {
        CheckFolder(dir);
        foreach (var sub in Directory.GetDirectories(dir)) CleanPackage(sub);
        foreach (var file in Directory.GetFiles(dir)) File.Delete(file);
        Directory.Delete(dir);
    }

    static void CheckProgram(string dir) {
        CheckFolder(dir);
        string manifest=Path.Combine(dir,"installed.flag");
        if(!File.Exists(manifest))throw new IOException("Папка bin занята. Существующие файлы сохранены.");
        var known=new System.Collections.Generic.HashSet<string>(File.ReadAllLines(manifest),StringComparer.OrdinalIgnoreCase);
        CheckFiles(dir,dir,known);
    }
    static void CheckFiles(string dir,string baseDir,System.Collections.Generic.HashSet<string> known) {
        CheckFolder(dir);
        foreach(var file in Directory.GetFiles(dir)) {
            string rel=file.Substring(baseDir.Length+1);
            if(rel!="installed.flag" && !known.Contains(rel))throw new IOException("Перенеси личные файлы из папки bin перед обновлением или удалением.");
        }
        foreach(var sub in Directory.GetDirectories(dir)) CheckFiles(sub,baseDir,known);
    }
    static void RemoveProgram(string dir) {
        if(!Directory.Exists(dir))return;
        CheckProgram(dir);
        CleanPackage(dir);
    }
#if !REMOVE
    static void Install(bool register) {
        Directory.CreateDirectory(root);
        CheckFolder(root);CheckClosed();
        if (Directory.Exists(app)) CheckProgram(app);
        string tag=Guid.NewGuid().ToString("N");
        string scratch=Path.Combine(root,"stage-"+tag);
        string prior=Path.Combine(root,"old-"+tag);
        Directory.CreateDirectory(scratch);
        try {
            using(var stream=Assembly.GetExecutingAssembly().GetManifestResourceStream("payload"))
            using(var zip=new ZipArchive(stream,ZipArchiveMode.Read)) zip.ExtractToDirectory(scratch);
            string next=Path.Combine(scratch,"KADR-08");
            string demos=Path.Combine(next,"data");
            if (!Directory.Exists(data)) Directory.Move(demos,data);
            else CleanPackage(demos);
            string remove=Path.Combine(root,"Uninstall.exe");
            string tool=Path.Combine(scratch,"remove.exe");
            using(var src=Assembly.GetExecutingAssembly().GetManifestResourceStream("remover"))
            using(var dst=File.Create(tool))src.CopyTo(dst);
            var files=Directory.GetFiles(next,"*",SearchOption.AllDirectories);
            File.WriteAllLines(Path.Combine(next,"installed.flag"),Array.ConvertAll(files,f=>f.Substring(next.Length+1)));
            if (Directory.Exists(app)) Directory.Move(app,prior);
            try {
                Directory.Move(next,app);
                File.Copy(tool,remove,true);
            } catch {
                if(Directory.Exists(app))Directory.Move(app,next);
                if(Directory.Exists(prior))Directory.Move(prior,app);
                throw;
            }
            if(Directory.Exists(prior)) RemoveProgram(prior);
            if (!register) return;
            dynamic shell=Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
            dynamic shortcut=shell.CreateShortcut(menu);
            shortcut.TargetPath=exe;
            shortcut.WorkingDirectory=app;
            shortcut.Save();
            using(var key=Registry.CurrentUser.CreateSubKey(Key)) {
                key.SetValue("DisplayName","KADR-08");
                key.SetValue("DisplayVersion","0.6.0-alpha");
                key.SetValue("DisplayIcon",exe);
                key.SetValue("InstallLocation",root);
                key.SetValue("UninstallString","\""+remove+"\"");
                key.SetValue("NoModify",1);key.SetValue("NoRepair",1);
            }
        } finally { if(Directory.Exists(scratch)) CleanPackage(scratch); }
    }
#endif
}
