#ifndef ALCU_H
# define ALCU_H

# include <stddef.h>

# define MAX_ITEMS 10000
# define MAX_TAKE  3
# define LINE_CAP  64
# define IN_CAP    4096
# define OUT_CAP   8192

typedef struct s_in
{
	int		fd;
	int		eof;
	int		tried_tty;
	size_t	pos;
	size_t	len;
	char	buf[IN_CAP];
}	t_in;

typedef struct s_out
{
	int		fd;
	size_t	len;
	char	buf[OUT_CAP];
}	t_out;

/* io.c: tiny buffered I/O built only on read(2) / write(2) */
void	in_init(t_in *in, int fd);
int		in_getline(t_in *in, char *line, size_t *len, int *trunc);
void	out_init(t_out *out, int fd);
void	out_flush(t_out *out);
void	out_char(t_out *out, char c);
void	out_repeat(t_out *out, char c, size_t n);
void	out_str(t_out *out, const char *s);
void	out_nbr(t_out *out, unsigned long n);

/* board.c: parsing. Returns 0 on success, -1 when the board is incorrect. */
int		board_read(t_in *in, int from_stdin, int **heaps, size_t *n);

/* ai.c */
unsigned char	*ai_prepare(const int *heaps, size_t n);
int				ai_pick(const int *heaps, const unsigned char *win, size_t n);

/* game.c: returns 0 when the game was played to the end, -1 otherwise */
int		game_run(int *heaps, size_t n, t_in *play, t_out *out);

#endif
