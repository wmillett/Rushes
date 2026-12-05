#include <fcntl.h>
#include <stdlib.h>
#include <unistd.h>
#include "alcu.h"

#define PROMPT "Please choose between 1 and 3 items\n"

static void	display(t_out *out, const int *heaps, size_t n, size_t width)
{
	size_t	i;
	size_t	j;
	size_t	w;

	i = 0;
	while (i < n)
	{
		if (heaps[i] > 0)
		{
			w = 2 * (size_t)heaps[i] - 1;
			out_repeat(out, ' ', (width - w) / 2);
			j = 0;
			while (j < (size_t)heaps[i])
			{
				if (j)
					out_char(out, ' ');
				out_char(out, '|');
				j++;
			}
			out_char(out, '\n');
		}
		i++;
	}
}

/* The player's answers may come from a terminal even if stdin was a redirected
** board file (as in the subject's example): on EOF, try /dev/tty once. */
static int	reopen_tty(t_in *in)
{
	int	fd;

	if (in->tried_tty)
		return (0);
	in->tried_tty = 1;
	fd = open("/dev/tty", O_RDONLY);
	if (fd < 0)
		return (0);
	in->fd = fd;
	in->eof = 0;
	in->pos = 0;
	in->len = 0;
	return (1);
}

static int	valid_choice(const char *s, size_t len, int trunc, int k)
{
	int	v;

	if (trunc || len != 1 || s[0] < '1' || s[0] > '0' + MAX_TAKE)
		return (0);
	v = s[0] - '0';
	if (v > k)
		return (0);
	return (v);
}

/* Asks until a valid number is given. Returns 0 if the input is exhausted. */
static int	ask_player(t_in *play, t_out *out, int k)
{
	char	line[LINE_CAP];
	size_t	len;
	int		trunc;
	int		r;
	int		v;

	while (1)
	{
		out_str(out, PROMPT);
		out_flush(out);
		r = in_getline(play, line, &len, &trunc);
		if (r == 0 && reopen_tty(play))
			continue ;
		if (r <= 0)
			return (0);
		v = valid_choice(line, len, trunc, k);
		if (v)
			return (v);
		out_str(out, line);
		out_str(out, " - Invalid choice\n");
	}
}

int	game_run(int *heaps, size_t n, t_in *play, t_out *out)
{
	unsigned char	*win;
	size_t			width;
	size_t			i;
	int				ai_turn;
	int				t;

	win = ai_prepare(heaps, n);
	if (!win)
		return (-1);
	width = 1;
	i = 0;
	while (i < n)
	{
		if (2 * (size_t)heaps[i] - 1 > width)
			width = 2 * (size_t)heaps[i] - 1;
		i++;
	}
	display(out, heaps, n, width);
	ai_turn = 1;
	while (1)
	{
		if (ai_turn)
		{
			t = ai_pick(heaps, win, n);
			out_str(out, "AI took ");
			out_nbr(out, (unsigned long)t);
			out_char(out, '\n');
		}
		else
			t = ask_player(play, out, heaps[n - 1]);
		if (t == 0)
			return (free(win), out_flush(out), -1);
		heaps[n - 1] -= t;
		if (heaps[n - 1] == 0)
			n--;
		if (n == 0)
			break ;
		display(out, heaps, n, width);
		ai_turn = !ai_turn;
	}
	if (ai_turn)
		out_str(out, "You are the winner! Congratulations!\n");
	else
		out_str(out, "The AI is the winner. Better luck next time!\n");
	return (free(win), out_flush(out), 0);
}
