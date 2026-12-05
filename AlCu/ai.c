#include <stdlib.h>
#include "alcu.h"

/*
** Heaps are consumed from the last line to the first one, 1 to 3 items per
** turn, and whoever removes the very last item loses.
**
** Let w be "the player to move at the START of the next heap wins" (w is true
** after the final heap: whoever has to move there did not take the last item).
** With k items left in the current heap, the player to move LOSES exactly when
**     w  true  : k % 4 == 1
**     w  false : k % 4 == 0   (k == 0 included: he has to open a lost heap)
** A move is good when it leaves the opponent in such a position.
*/
static int	is_losing(int k, int w)
{
	if (w)
		return (k % 4 == 1);
	return (k % 4 == 0);
}

/* win[i] = the player who opens heap i (full, heaps 0..i-1 still to come) wins.
** Must be computed on the initial heap sizes. */
unsigned char	*ai_prepare(const int *heaps, size_t n)
{
	unsigned char	*win;
	size_t			i;
	int				w;

	win = malloc(n);
	if (!win)
		return (NULL);
	w = 1;
	i = 0;
	while (i < n)
	{
		win[i] = (unsigned char)!is_losing(heaps[i], w);
		w = win[i];
		i++;
	}
	return (win);
}

/* Winning move if there is one, otherwise the smallest one (the longest game,
** which gives the opponent the most chances to make a mistake). */
int	ai_pick(const int *heaps, const unsigned char *win, size_t n)
{
	size_t	idx;
	int		k;
	int		w;
	int		t;
	int		max;

	idx = n - 1;
	k = heaps[idx];
	w = 1;
	if (idx > 0)
		w = win[idx - 1];
	max = (k < MAX_TAKE) ? k : MAX_TAKE;
	t = 1;
	while (t <= max)
	{
		if (is_losing(k - t, w))
			return (t);
		t++;
	}
	return (1);
}
