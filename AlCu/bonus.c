/*
** AlCu bonus: terminal visualizer (plain ANSI escapes + termios, no library).
** Built separately:  make bonus   ->   ./alcu_bonus [--fast] [board_file]
** The mandatory ./alcu is not touched by this file.
*/
#include <errno.h>
#include <fcntl.h>
#include <signal.h>
#include <stdlib.h>
#include <sys/ioctl.h>
#include <sys/select.h>
#include <termios.h>
#include <time.h>
#include <unistd.h>
#include "alcu.h"

enum e_key { K_NONE, K_LEFT, K_RIGHT, K_ENTER, K_QUIT, K_REDRAW, K_1, K_2, K_3 };

typedef struct s_ui
{
	t_out	out;
	int		*heaps;
	size_t	n;
	unsigned long	left;
	int		hl;			/* how many items of the last heap are highlighted */
	int		hl_ai;		/* highlight colour: AI (red) or player (yellow) */
	int		sel;
	int		fast;
	const char	*status;
	const char	*hint;
	int		status_n;	/* optional number appended to the status */
}	t_ui;

static struct termios		g_saved;
static int					g_fd = -1;
static int					g_raw = 0;
static volatile sig_atomic_t	g_resized = 0;

static const int	g_palette[8] = {39, 45, 81, 114, 150, 185, 215, 209};

/* ------------------------------------------------------------ terminal */

static void	restore(void)
{
	static const char	seq[] = "\033[0m\033[?25h\033[?1049l";
	ssize_t				r;

	if (!g_raw)
		return ;
	g_raw = 0;
	r = write(g_fd, seq, sizeof(seq) - 1);
	(void)r;
	tcsetattr(g_fd, TCSAFLUSH, &g_saved);
}

static void	on_fatal(int sig)
{
	restore();
	_exit(128 + sig);
}

static void	on_winch(int sig)
{
	(void)sig;
	g_resized = 1;
}

static int	term_setup(void)
{
	struct termios		raw;
	struct sigaction	sa;
	static const char	seq[] = "\033[?1049h\033[?25l";
	ssize_t				r;

	g_fd = open("/dev/tty", O_RDWR);
	if (g_fd < 0 || tcgetattr(g_fd, &g_saved) < 0)
		return (-1);
	raw = g_saved;
	raw.c_lflag &= (tcflag_t)~(ICANON | ECHO);
	raw.c_cc[VMIN] = 1;
	raw.c_cc[VTIME] = 0;
	if (tcsetattr(g_fd, TCSAFLUSH, &raw) < 0)
		return (-1);
	g_raw = 1;
	sa.sa_flags = 0;			/* no SA_RESTART: read() must wake up on resize */
	sigemptyset(&sa.sa_mask);
	sa.sa_handler = on_fatal;
	sigaction(SIGINT, &sa, NULL);
	sigaction(SIGTERM, &sa, NULL);
	sigaction(SIGHUP, &sa, NULL);
	sa.sa_handler = on_winch;
	sigaction(SIGWINCH, &sa, NULL);
	atexit(restore);
	r = write(g_fd, seq, sizeof(seq) - 1);
	(void)r;
	return (0);
}

static void	pause_ms(t_ui *u, long ms)
{
	struct timespec	ts;

	if (u->fast)
		return ;
	ts.tv_sec = ms / 1000;
	ts.tv_nsec = (ms % 1000) * 1000000L;
	while (nanosleep(&ts, &ts) < 0 && errno == EINTR)
		;
}

static int	key_waiting(int fd, long ms)
{
	fd_set			set;
	struct timeval	tv;

	FD_ZERO(&set);
	FD_SET(fd, &set);
	tv.tv_sec = 0;
	tv.tv_usec = ms * 1000;
	return (select(fd + 1, &set, NULL, NULL, &tv) > 0);
}

static int	read_escape(void)
{
	char	c[2];

	if (!key_waiting(g_fd, 60))
		return (K_QUIT);				/* a lone ESC */
	if (read(g_fd, &c[0], 1) != 1 || c[0] != '[')
		return (K_NONE);
	if (!key_waiting(g_fd, 60) || read(g_fd, &c[1], 1) != 1)
		return (K_NONE);
	if (c[1] == 'D' || c[1] == 'B')
		return (K_LEFT);
	if (c[1] == 'C' || c[1] == 'A')
		return (K_RIGHT);
	return (K_NONE);
}

static int	read_key(void)
{
	char	c;
	ssize_t	r;

	r = read(g_fd, &c, 1);
	if (r < 0)
		return (errno == EINTR ? K_REDRAW : K_QUIT);
	if (r == 0)
		return (K_QUIT);
	if (c == '\033')
		return (read_escape());
	if (c == 'q' || c == 'Q' || c == 3)
		return (K_QUIT);
	if (c == '\n' || c == '\r' || c == ' ')
		return (K_ENTER);
	if (c == 'a' || c == 'h')
		return (K_LEFT);
	if (c == 'd' || c == 'l')
		return (K_RIGHT);
	if (c >= '1' && c <= '3')
		return (K_1 + (c - '1'));
	return (K_NONE);
}

/* ------------------------------------------------------------ drawing */

static void	put_color(t_out *o, int c)
{
	out_str(o, "\033[38;5;");
	out_nbr(o, (unsigned long)c);
	out_char(o, 'm');
}

static void	put_ball(t_out *o, int *first, const char *glyph, int color)
{
	if (!*first)
		out_char(o, ' ');
	*first = 0;
	put_color(o, color);
	out_str(o, glyph);
}

static void	draw_heap(t_ui *u, size_t idx, int active, int cols)
{
	t_out	*o;
	int		count;
	int		hl;
	int		first;
	int		i;
	int		b;
	int		color;

	o = &u->out;
	count = u->heaps[idx];
	hl = active ? u->hl : 0;
	color = g_palette[idx % 8];
	first = 1;
	if (!active)
		out_str(o, "\033[2m");
	else
		out_str(o, "\033[1m");
	if (count <= (cols - 4) / 2)
	{
		out_repeat(o, ' ', (size_t)(cols - (2 * count - 1)) / 2);
		for (i = 0; i < count; i++)
			if (i >= count - hl)
				put_ball(o, &first, "\xe2\x97\x89", u->hl_ai ? 196 : 226);
			else
				put_ball(o, &first, "\xe2\x97\x8f", color);
	}
	else
	{
		b = (cols - 11 - 2 * hl) / 2;
		out_repeat(o, ' ', 2);
		for (i = 0; i < b; i++)
			put_ball(o, &first, "\xe2\x97\x8f", color);
		put_color(o, color);
		out_str(o, first ? "\xe2\x80\xa6" : " \xe2\x80\xa6");
		for (i = 0; i < hl; i++)
			put_ball(o, &first, "\xe2\x97\x89", u->hl_ai ? 196 : 226);
		put_color(o, color);
		out_str(o, " (");
		out_nbr(o, (unsigned long)count);
		out_char(o, ')');
	}
	out_str(o, "\033[0m\033[K\n");
}

static void	draw_choices(t_ui *u, int k)
{
	t_out	*o;
	int		v;

	o = &u->out;
	out_str(o, "  Take: ");
	for (v = 1; v <= MAX_TAKE; v++)
	{
		if (v > k)
			out_str(o, "\033[2m");
		else if (v == u->sel)
			out_str(o, "\033[1;30;43m");
		out_str(o, v == u->sel ? "[ " : "  ");
		out_nbr(o, (unsigned long)v);
		out_str(o, v == u->sel ? " ]" : "  ");
		out_str(o, "\033[0m ");
	}
}

static void	render(t_ui *u)
{
	struct winsize	ws;
	int				rows;
	int				cols;
	int				avail;
	size_t			from;
	size_t			i;

	rows = 24;
	cols = 80;
	if (ioctl(g_fd, TIOCGWINSZ, &ws) == 0 && ws.ws_row > 0 && ws.ws_col > 0)
	{
		rows = ws.ws_row;
		cols = ws.ws_col;
	}
	if (cols < 24)
		cols = 24;
	g_resized = 0;
	out_str(&u->out, "\033[H\033[1m  AlCu\033[0m  you vs AI   heaps ");
	out_nbr(&u->out, u->n);
	out_str(&u->out, " \xc2\xb7 items ");
	out_nbr(&u->out, u->left);
	out_str(&u->out, "\033[K\n\033[K\n");
	avail = rows - 6;
	if (avail < 1)
		avail = 1;
	from = 0;
	if (u->n > (size_t)avail)
	{
		from = u->n - (size_t)avail + 1;
		out_str(&u->out, "\033[2m");
		out_repeat(&u->out, ' ', (size_t)cols / 2 - 6);
		out_nbr(&u->out, from);
		out_str(&u->out, " more heaps \xe2\x8b\xae\033[0m\033[K\n");
	}
	for (i = from; i < u->n; i++)
		draw_heap(u, i, i == u->n - 1, cols);
	out_str(&u->out, "\033[K\n  ");
	out_str(&u->out, u->status);
	if (u->status_n > 0)
		out_nbr(&u->out, (unsigned long)u->status_n);
	out_str(&u->out, "\033[K\n");
	if (u->hint)
		out_str(&u->out, u->hint);
	else if (u->n > 0 && u->status_n == 0 && u->sel > 0)
		draw_choices(u, u->heaps[u->n - 1]);
	out_str(&u->out, "\033[K\033[J");
	out_flush(&u->out);
}

/* ------------------------------------------------------------ game */

static int	choose(t_ui *u)
{
	int	k;
	int	key;
	int	max;

	k = u->heaps[u->n - 1];
	max = k < MAX_TAKE ? k : MAX_TAKE;
	u->sel = 1;
	u->hl_ai = 0;
	u->status = "Your turn \xe2\x80\x94 \xe2\x86\x90/\xe2\x86\x92 or 1-3, Enter to confirm, q to quit";
	u->status_n = 0;
	u->hint = NULL;
	while (1)
	{
		u->hl = u->sel;
		render(u);
		key = read_key();
		if (key == K_QUIT)
			return (0);
		if (key == K_ENTER)
			return (u->sel);
		if (key == K_LEFT && u->sel > 1)
			u->sel--;
		else if (key == K_RIGHT && u->sel < max)
			u->sel++;
		else if (key >= K_1 && key - K_1 + 1 <= max)
			u->sel = key - K_1 + 1;
	}
}

static void	take(t_ui *u, int t)
{
	int	i;

	u->hint = "";
	for (i = 0; i < t; i++)
	{
		u->heaps[u->n - 1]--;
		u->left--;
		u->hl = t - i - 1;
		if (u->heaps[u->n - 1] == 0)
			u->n--;
		render(u);
		pause_ms(u, 140);
	}
	u->hl = 0;
}

static int	ai_move(t_ui *u, const unsigned char *win)
{
	int	t;

	u->hl = 0;
	u->hl_ai = 1;
	u->sel = 0;
	u->hint = "";
	u->status = "AI is thinking\xe2\x80\xa6";
	u->status_n = 0;
	render(u);
	pause_ms(u, 700);
	t = ai_pick(u->heaps, win, u->n);
	u->hl = t;
	u->status = "AI takes ";
	u->status_n = t;
	render(u);
	pause_ms(u, 900);
	return (t);
}

static int	play(t_ui *u)
{
	unsigned char	*win;
	int				ai_turn;
	int				t;

	win = ai_prepare(u->heaps, u->n);
	if (!win)
		return (-1);
	ai_turn = 1;
	while (1)
	{
		t = ai_turn ? ai_move(u, win) : choose(u);
		if (t == 0)
			return (free(win), 0);
		take(u, t);
		if (u->n == 0)
			break ;
		ai_turn = !ai_turn;
	}
	free(win);
	u->sel = 0;
	u->hint = "  Press any key to leave.";
	u->status = ai_turn ? "You are the winner! Congratulations!"
		: "The AI is the winner. Better luck next time!";
	u->status_n = 0;
	render(u);
	read_key();
	return (1);
}

/* ------------------------------------------------------------ main */

static int	error(int *heaps)
{
	ssize_t	r;

	free(heaps);
	r = write(2, "ERROR\n", 6);
	(void)r;
	return (1);
}

int	main(int ac, char **av)
{
	t_ui	u;
	t_in	in;
	char	*file;
	int		fd;
	int		i;
	int		ret;

	file = NULL;
	u.fast = 0;
	for (i = 1; i < ac; i++)
	{
		if (av[i][0] == '-' && av[i][1] == '-' && av[i][2] == 'f'
			&& av[i][3] == 'a' && av[i][4] == 's' && av[i][5] == 't'
			&& av[i][6] == '\0')
			u.fast = 1;
		else if (file)
			return (error(NULL));
		else
			file = av[i];
	}
	fd = file ? open(file, O_RDONLY) : 0;
	if (fd < 0)
		return (error(NULL));
	in_init(&in, fd);
	ret = board_read(&in, file == NULL, &u.heaps, &u.n);
	if (file)
		close(fd);
	if (ret < 0)
		return (error(NULL));
	u.left = 0;
	for (i = 0; i < (int)u.n; i++)
		u.left += (unsigned long)u.heaps[i];
	u.hl = 0;
	u.sel = 0;
	u.hint = "";
	u.status = "";
	u.status_n = 0;
	if (term_setup() < 0)
	{
		free(u.heaps);
		ret = (int)write(2, "alcu_bonus needs a terminal\n", 28);
		return (1);
	}
	out_init(&u.out, g_fd);
	ret = play(&u);
	restore();
	if (ret == 0)
		ret = (int)write(1, "Game quit.\n", 11);
	free(u.heaps);
	return (ret < 0);
}
