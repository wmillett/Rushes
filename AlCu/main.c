#include <fcntl.h>
#include <stdlib.h>
#include <unistd.h>
#include "alcu.h"

static int	error(int *heaps)
{
	free(heaps);
	write(2, "ERROR\n", 6);
	return (1);
}

int	main(int ac, char **av)
{
	t_in	stdin_in;
	t_in	file_in;
	t_out	out;
	int		*heaps;
	size_t	n;
	int		ret;
	int		fd;

	if (ac > 2)
		return (error(NULL));
	in_init(&stdin_in, 0);
	out_init(&out, 1);
	if (ac == 2)
	{
		fd = open(av[1], O_RDONLY);
		if (fd < 0)
			return (error(NULL));
		in_init(&file_in, fd);
		ret = board_read(&file_in, 0, &heaps, &n);
		close(fd);
	}
	else
		ret = board_read(&stdin_in, 1, &heaps, &n);
	if (ret < 0)
		return (error(NULL));
	ret = game_run(heaps, n, &stdin_in, &out);
	free(heaps);
	if (stdin_in.tried_tty && stdin_in.fd > 2)
		close(stdin_in.fd);
	return (ret < 0);
}
