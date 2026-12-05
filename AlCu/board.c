#include <stdlib.h>
#include "alcu.h"

/* Parses one board line. Digits only, value in 1..MAX_ITEMS. */
static int	parse_heap(const char *s, size_t len, int trunc)
{
	size_t	i;
	long	v;

	if (len == 0 || trunc)
		return (-1);
	v = 0;
	i = 0;
	while (i < len)
	{
		if (s[i] < '0' || s[i] > '9')
			return (-1);
		v = v * 10 + (s[i] - '0');
		if (v > MAX_ITEMS)
			return (-1);
		i++;
	}
	if (v < 1)
		return (-1);
	return ((int)v);
}

static int	push(int **heaps, size_t *n, size_t *cap, int v)
{
	int		*bigger;
	size_t	i;

	if (*n == *cap)
	{
		*cap = (*cap == 0) ? 16 : *cap * 2;
		bigger = malloc(*cap * sizeof(int));
		if (!bigger)
			return (-1);
		i = 0;
		while (i < *n)
		{
			bigger[i] = (*heaps)[i];
			i++;
		}
		free(*heaps);
		*heaps = bigger;
	}
	(*heaps)[(*n)++] = v;
	return (0);
}

/* After the first empty line of a FILE, only empty lines may follow. */
static int	only_blank_left(t_in *in)
{
	char	line[LINE_CAP];
	size_t	len;
	int		trunc;
	int		r;

	while (1)
	{
		r = in_getline(in, line, &len, &trunc);
		if (r < 0)
			return (-1);
		if (r == 0)
			return (0);
		if (len > 0 || trunc)
			return (-1);
	}
}

static void	fail(int **heaps, size_t *n)
{
	free(*heaps);
	*heaps = NULL;
	*n = 0;
}

/* stdin mode: an empty line (or EOF) ends the board, the rest of stdin is kept
** for the player's answers. File mode: empty lines are only tolerated at the
** end of the file. */
int	board_read(t_in *in, int from_stdin, int **heaps, size_t *n)
{
	char	line[LINE_CAP];
	size_t	len;
	size_t	cap;
	int		trunc;
	int		r;
	int		v;

	*heaps = NULL;
	*n = 0;
	cap = 0;
	while (1)
	{
		r = in_getline(in, line, &len, &trunc);
		if (r < 0)
			return (fail(heaps, n), -1);
		if (r == 0 || (len == 0 && !trunc))
			break ;
		v = parse_heap(line, len, trunc);
		if (v < 0 || push(heaps, n, &cap, v) < 0)
			return (fail(heaps, n), -1);
	}
	if ((r == 1 && !from_stdin && only_blank_left(in) < 0) || *n == 0)
		return (fail(heaps, n), -1);
	return (0);
}
