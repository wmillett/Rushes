NAME	= alcu
CC		= cc
CFLAGS	= -Wall -Wextra -Werror
SRCS	= main.c io.c board.c ai.c game.c
OBJS	= $(SRCS:.c=.o)

BONUS		= alcu_bonus
BONUS_OBJS	= bonus.o io.o board.o ai.o

all: $(NAME)

$(NAME): $(OBJS)
	$(CC) $(CFLAGS) -o $(NAME) $(OBJS)

%.o: %.c alcu.h
	$(CC) $(CFLAGS) -c $< -o $@

bonus: $(BONUS)

$(BONUS): $(BONUS_OBJS)
	$(CC) $(CFLAGS) -o $(BONUS) $(BONUS_OBJS)

clean:
	rm -f $(OBJS) bonus.o

fclean: clean
	rm -f $(NAME) $(BONUS)

re: fclean all

.PHONY: all clean fclean re bonus
