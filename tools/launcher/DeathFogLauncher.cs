// Full-screen "Live or Beta?" launcher for the Death Fog web game.
// It holds no game files: it opens the websites in Edge, so it is always up to date.
// Built by build.ps1 with the C# compiler that ships with Windows (C# 5 syntax only).
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Text;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows.Forms;

static class Program
{
    [STAThread]
    static void Main()
    {
        Native.SetProcessDPIAware();
        Application.EnableVisualStyles();
        Application.Run(new Launcher());
    }
}

sealed class Choice
{
    public string Title, Note, Url;
}

sealed class Launcher : Form
{
    const int HoldToLeaveMs = 1500;

    readonly List<Choice> choices = new List<Choice>();
    readonly Rectangle[] tiles = new Rectangle[4];
    readonly Timer timer = new Timer();
    int selected;
    Point? pointer;
    ushort lastPad = 0xFFFF;      // start "all held" so a button still down from Steam does not click
    BrowserSession session;
    DateTime? chordSince;
    string message = "";

    public Launcher()
    {
        // links.txt next to the exe can change the addresses without rebuilding.
        choices.Add(new Choice { Title = "LIVE", Note = "The public game", Url = "https://george-the-g.github.io/SF-DEATH-FOG-DETECTION/v3/" });
        choices.Add(new Choice { Title = "BETA", Note = "Newest work, tried here first", Url = "https://deathfog-beta.dgcnpbvrvf.workers.dev/v3/" });
        // Split screen is its own page, which the game itself has no way to yet.
        choices.Add(new Choice { Title = "SPLIT SCREEN", Note = "2 to 4 players, a controller each (beta)", Url = "https://deathfog-beta.dgcnpbvrvf.workers.dev/v3/party.html" });
        ReadLinks();
        choices.Add(new Choice { Title = "QUIT", Note = "", Url = null });

        Text = "Death Fog";
        FormBorderStyle = FormBorderStyle.None;
        StartPosition = FormStartPosition.Manual;
        Bounds = Screen.PrimaryScreen.Bounds;
        BackColor = Color.FromArgb(14, 18, 26);
        DoubleBuffered = true;
        KeyPreview = true;

        timer.Interval = 50;
        timer.Tick += delegate { Tick(); };
        timer.Start();
    }

    void ReadLinks()
    {
        string path = Path.Combine(Application.StartupPath, "links.txt");
        if (!File.Exists(path)) return;
        foreach (string line in File.ReadAllLines(path))
        {
            int eq = line.IndexOf('=');
            if (eq < 0 || line.TrimStart().StartsWith("#")) continue;
            string name = line.Substring(0, eq).Trim().ToUpperInvariant();
            string url = line.Substring(eq + 1).Trim();
            if (!url.StartsWith("https://")) continue;
            foreach (Choice c in choices) if (c.Title == name) c.Url = url;
        }
    }

    protected override void OnShown(EventArgs e)
    {
        base.OnShown(e);
        Activate();
        Native.SetForegroundWindow(Handle);
    }

    protected override void OnFormClosed(FormClosedEventArgs e)
    {
        if (session != null) session.Dispose();
        base.OnFormClosed(e);
    }

    // ---- input ----

    void Tick()
    {
        ushort pad = Native.PadButtons();
        ushort pressed = (ushort)(pad & ~lastPad);
        lastPad = pad;

        if (session != null) { WatchGame(); return; }

        if ((pressed & Native.Left) != 0) Choose(-1);
        if ((pressed & Native.Right) != 0) Choose(1);
        if ((pressed & Native.Up) != 0) Choose(-1);
        if ((pressed & Native.Down) != 0) Choose(1);
        if ((pressed & (Native.A | Native.Start)) != 0) Pick();
        if ((pressed & Native.B) != 0) Close();
    }

    protected override bool ProcessCmdKey(ref Message msg, Keys key)
    {
        if (session == null)
        {
            if (key == Keys.Left || key == Keys.Up) { Choose(-1); return true; }
            if (key == Keys.Right || key == Keys.Down || key == Keys.Tab) { Choose(1); return true; }
            if (key == Keys.Enter || key == Keys.Space) { Pick(); return true; }
            if (key == Keys.Escape) { Close(); return true; }
        }
        return base.ProcessCmdKey(ref msg, key);
    }

    protected override void OnMouseMove(MouseEventArgs e)
    {
        // Windows sends a "move" when a window appears under a resting pointer; only real
        // movement may take the selection away from the controller or keyboard.
        Point at = Control.MousePosition;
        if (pointer == null || pointer.Value == at) { pointer = at; return; }
        pointer = at;
        for (int i = 0; i < choices.Count; i++)
            if (tiles[i].Contains(e.Location) && selected != i) { selected = i; Invalidate(); }
    }

    protected override void OnMouseClick(MouseEventArgs e)
    {
        if (session != null) return;
        for (int i = 0; i < choices.Count; i++)
            if (tiles[i].Contains(e.Location)) { selected = i; Pick(); return; }
    }

    void Choose(int step)
    {
        selected = Math.Max(0, Math.Min(choices.Count - 1, selected + step));
        Invalidate();
    }

    // ---- the game ----

    void Pick()
    {
        Choice c = choices[selected];
        if (c.Url == null) { Close(); return; }
        try
        {
            session = BrowserSession.Start(c.Url);
            message = "Opening " + c.Title + "...";
            chordSince = null;
        }
        catch (Exception ex) { message = "Could not open the browser: " + ex.Message; }
        Invalidate();
    }

    void WatchGame()
    {
        bool chord = Native.OnePadHolds(Native.Back | Native.Start);
        if (!chord) chordSince = null;
        else if (chordSince == null) chordSince = DateTime.UtcNow;
        else if ((DateTime.UtcNow - chordSince.Value).TotalMilliseconds >= HoldToLeaveMs)
        {
            chordSince = null;
            session.AskToClose();
        }

        if (!session.Finished()) return;
        session.Dispose();
        session = null;
        message = "";
        lastPad = 0xFFFF;
        Invalidate();
        Activate();
        Native.SetForegroundWindow(Handle);
    }

    // ---- drawing ----

    protected override void OnPaint(PaintEventArgs e)
    {
        Graphics g = e.Graphics;
        g.SmoothingMode = SmoothingMode.AntiAlias;
        g.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;
        int w = ClientSize.Width, h = ClientSize.Height;

        using (var centre = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center })
        using (var title = new Font("Segoe UI", h / 11f, FontStyle.Bold, GraphicsUnit.Pixel))
        using (var big = new Font("Segoe UI", h / 16f, FontStyle.Bold, GraphicsUnit.Pixel))
        using (var small = new Font("Segoe UI", h / 45f, FontStyle.Regular, GraphicsUnit.Pixel))
        using (var ink = new SolidBrush(Color.FromArgb(232, 238, 246)))
        using (var dim = new SolidBrush(Color.FromArgb(140, 154, 172)))
        {
            g.DrawString("DEATH FOG", title, ink, new RectangleF(0, h * 0.10f, w, h * 0.16f), centre);

            int tw = (int)(w * 0.25), th = (int)(h * 0.28), gap = (int)(w * 0.03);
            int left = (w - 3 * tw - 2 * gap) / 2;
            for (int i = 0; i < 3; i++)
                tiles[i] = new Rectangle(left + i * (tw + gap), (int)(h * 0.36), tw, th);
            tiles[3] = new Rectangle(w / 2 - tw / 3, (int)(h * 0.70), tw * 2 / 3, (int)(h * 0.09));

            for (int i = 0; i < choices.Count; i++)
            {
                Rectangle r = tiles[i];
                bool on = i == selected;
                using (var fill = new SolidBrush(on ? Color.FromArgb(44, 76, 112) : Color.FromArgb(26, 33, 46)))
                    g.FillRectangle(fill, r);
                if (on)
                    using (var edge = new Pen(Color.FromArgb(255, 176, 64), Math.Max(3, h / 180)))
                        g.DrawRectangle(edge, r);
                if (choices[i].Url == null)
                    g.DrawString(choices[i].Title, small, ink, r, centre);
                else
                {
                    g.DrawString(choices[i].Title, big, ink, new RectangleF(r.X, r.Y, r.Width, r.Height * 0.75f), centre);
                    g.DrawString(choices[i].Note, small, dim, new RectangleF(r.X, r.Y + r.Height * 0.65f, r.Width, r.Height * 0.25f), centre);
                }
            }

            g.DrawString(message, small, ink, new RectangleF(0, h * 0.82f, w, h * 0.05f), centre);
            g.DrawString("A / Enter: play     B / Esc: quit\nIn the game, hold View + Menu (or press Alt+F4) to come back here",
                small, dim, new RectangleF(0, h * 0.88f, w, h * 0.09f), centre);
        }
    }
}

// One Edge window in its own profile, held in a job object so that every Edge
// process it starts can be found and, if need be, ended together.
sealed class BrowserSession : IDisposable
{
    IntPtr job;
    readonly DateTime started = DateTime.UtcNow;
    DateTime? windowGoneSince;
    DateTime? closeAskedAt;
    bool hadWindow;

    public static BrowserSession Start(string url)
    {
        string edge = FindEdge();
        string profile = Path.Combine(Application.StartupPath, "edge-profile");
        var s = new BrowserSession();
        s.job = Native.NewKillOnCloseJob();

        var args = new StringBuilder();
        args.Append("--user-data-dir=\"").Append(profile).Append("\" ");
        args.Append("--app=\"").Append(url).Append("\" ");
        args.Append("--start-fullscreen --no-first-run --no-default-browser-check ");
        args.Append("--disable-background-mode ");
        // Controller buttons do not count as the click or key that unlocks sound.
        args.Append("--autoplay-policy=no-user-gesture-required");

        Process p = Process.Start(new ProcessStartInfo(edge, args.ToString()) { UseShellExecute = false });
        if (!Native.AssignProcessToJobObject(s.job, p.Handle))
            throw new InvalidOperationException("could not track the browser process");
        return s;
    }

    static string FindEdge()
    {
        foreach (var root in new[] { Environment.SpecialFolder.ProgramFilesX86, Environment.SpecialFolder.ProgramFiles })
        {
            string path = Path.Combine(Environment.GetFolderPath(root), @"Microsoft\Edge\Application\msedge.exe");
            if (File.Exists(path)) return path;
        }
        throw new FileNotFoundException("Microsoft Edge was not found");
    }

    List<IntPtr> Windows()
    {
        var found = new List<IntPtr>();
        Native.EnumWindows(delegate(IntPtr hwnd, IntPtr l)
        {
            if (!Native.IsWindowVisible(hwnd)) return true;
            var cls = new StringBuilder(64);
            Native.GetClassName(hwnd, cls, cls.Capacity);
            if (!cls.ToString().StartsWith("Chrome_WidgetWin")) return true;
            uint pid;
            Native.GetWindowThreadProcessId(hwnd, out pid);
            if (Native.InJob(pid, job)) found.Add(hwnd);
            return true;
        }, IntPtr.Zero);
        return found;
    }

    public void AskToClose()
    {
        foreach (IntPtr hwnd in Windows())
            Native.PostMessage(hwnd, Native.WM_CLOSE, IntPtr.Zero, IntPtr.Zero);
        closeAskedAt = DateTime.UtcNow;
    }

    public bool Finished()
    {
        // The page did not close when asked: end the browser.
        if (closeAskedAt != null && (DateTime.UtcNow - closeAskedAt.Value).TotalSeconds > 3) return true;

        if (Windows().Count > 0) { hadWindow = true; windowGoneSince = null; return false; }
        if (!hadWindow) return (DateTime.UtcNow - started).TotalSeconds > 30;
        if (windowGoneSince == null) windowGoneSince = DateTime.UtcNow;
        return (DateTime.UtcNow - windowGoneSince.Value).TotalSeconds > 1.5;
    }

    public void Dispose()
    {
        if (job != IntPtr.Zero) Native.CloseHandle(job);   // ends anything still running
        job = IntPtr.Zero;
    }
}

static class Native
{
    public const ushort Up = 0x0001, Down = 0x0002, Left = 0x0004, Right = 0x0008,
                        Start = 0x0010, Back = 0x0020, A = 0x1000, B = 0x2000;
    public const uint WM_CLOSE = 0x0010;

    [StructLayout(LayoutKind.Sequential)]
    struct XInputState
    {
        public uint Packet;
        public ushort Buttons;
        public byte LeftTrigger, RightTrigger;
        public short LX, LY, RX, RY;
    }

    [DllImport("xinput1_4.dll")]
    static extern uint XInputGetState(uint index, out XInputState state);

    // Buttons of all four pads together, with the left stick counted as the d-pad.
    public static ushort PadButtons()
    {
        ushort all = 0;
        for (uint i = 0; i < 4; i++)
        {
            XInputState s;
            if (XInputGetState(i, out s) != 0) continue;
            all |= s.Buttons;
            if (s.LX < -16000) all |= Left;
            if (s.LX > 16000) all |= Right;
            if (s.LY > 16000) all |= Up;
            if (s.LY < -16000) all |= Down;
        }
        return all;
    }

    // True if any single pad holds all of these: two players pressing one each do not count.
    public static bool OnePadHolds(int buttons)
    {
        for (uint i = 0; i < 4; i++)
        {
            XInputState s;
            if (XInputGetState(i, out s) == 0 && (s.Buttons & buttons) == buttons) return true;
        }
        return false;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct BasicLimits
    {
        public long PerProcessUserTime, PerJobUserTime;
        public uint LimitFlags;
        public UIntPtr MinWorkingSet, MaxWorkingSet;
        public uint ActiveProcessLimit;
        public UIntPtr Affinity;
        public uint PriorityClass, SchedulingClass;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct ExtendedLimits
    {
        public BasicLimits Basic;
        public ulong ReadOps, WriteOps, OtherOps, ReadBytes, WriteBytes, OtherBytes;
        public UIntPtr ProcessMemory, JobMemory, PeakProcessMemory, PeakJobMemory;
    }

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
    static extern IntPtr CreateJobObject(IntPtr security, string name);
    [DllImport("kernel32.dll")]
    static extern bool SetInformationJobObject(IntPtr job, int infoClass, ref ExtendedLimits info, int length);
    [DllImport("kernel32.dll")]
    public static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
    [DllImport("kernel32.dll")]
    static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);
    [DllImport("kernel32.dll")]
    static extern bool IsProcessInJob(IntPtr process, IntPtr job, out bool result);
    [DllImport("kernel32.dll")]
    public static extern bool CloseHandle(IntPtr handle);

    public static IntPtr NewKillOnCloseJob()
    {
        IntPtr job = CreateJobObject(IntPtr.Zero, null);
        var info = new ExtendedLimits();
        info.Basic.LimitFlags = 0x2000;   // JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
        SetInformationJobObject(job, 9, ref info, Marshal.SizeOf(typeof(ExtendedLimits)));
        return job;
    }

    public static bool InJob(uint pid, IntPtr job)
    {
        IntPtr p = OpenProcess(0x1000, false, pid);   // PROCESS_QUERY_LIMITED_INFORMATION
        if (p == IntPtr.Zero) return false;
        bool result;
        bool ok = IsProcessInJob(p, job, out result);
        CloseHandle(p);
        return ok && result;
    }

    public delegate bool EnumProc(IntPtr hwnd, IntPtr l);
    [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc proc, IntPtr l);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hwnd);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr hwnd, StringBuilder text, int max);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
    [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr hwnd, uint msg, IntPtr w, IntPtr l);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hwnd);
    [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
}
