#include <errno.h>
#include <unistd.h>
#include "alcu.h"

void	in_init(t_in *in, int fd)
{
	in->fd = fd;
	in->eof = 0;
	in->tried_tty = 0;
	in->pos = 0;
	in->len = 0;
}

static int	in_fill(t_in *in)
{
	ssize_t	r;

	while (1)
	{
		r = read(in->fd, in->buf, IN_CAP);
		if (r >= 0)
			break ;
		if (errno != EINTR)
			return (-1);
	}
	if (r == 0)
	{
		in->eof = 1;
		return (0);
	}
	in->pos = 0;
	in->len = (size_t)r;
	return (1);
}

/* Reads one line (without the '\n') into line[LINE_CAP].
** Too long lines are cut and reported through *trunc.
** Returns 1 for a line, 0 on EOF with nothing read, -1 on read error. */
int	in_getline(t_in *in, char *line, size_t *len, int *trunc)
{
	size_t	n;
	int		got;
	int		r;
	char	c;

	n = 0;
	got = 0;
	*trunc = 0;
	while (1)
	{
		if (in->pos == in->len)
		{
			r = 0;
			if (!in->eof)
				r = in_fill(in);
			if (r < 0)
				return (-1);
			if (r == 0)
				break ;
		}
		c = in->buf[in->pos++];
		got = 1;
		if (c == '\n')
			break ;
		if (n < LINE_CAP - 1)
			line[n++] = c;
		else
			*trunc = 1;
	}
	if (!got)
		return (0);
	line[n] = '\0';
	*len = n;
	return (1);
}

void	out_init(t_out *out, int fd)
{
	out->fd = fd;
	out->len = 0;
}

void	out_flush(t_out *out)
{
	size_t	done;
	ssize_t	w;

	done = 0;
	while (done < out->len)
	{
		w = write(out->fd, out->buf + done, out->len - done);
		if (w < 0)
		{
			if (errno == EINTR)
				continue ;
			break ;
		}
		done += (size_t)w;
	}
	out->len = 0;
}

void	out_char(t_out *out, char c)
{
	if (out->len == OUT_CAP)
		out_flush(out);
	out->buf[out->len++] = c;
}

void	out_repeat(t_out *out, char c, size_t n)
{
	while (n--)
		out_char(out, c);
}

void	out_str(t_out *out, const char *s)
{
	while (*s)
		out_char(out, *s++);
}

void	out_nbr(t_out *out, unsigned long n)
{
	char	tmp[24];
	int		i;

	i = 0;
	if (n == 0)
		tmp[i++] = '0';
	while (n)
	{
		tmp[i++] = (char)('0' + n % 10);
		n /= 10;
	}
	while (i)
		out_char(out, tmp[--i]);
}
