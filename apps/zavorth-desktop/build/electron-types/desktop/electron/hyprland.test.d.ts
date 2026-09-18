/**
 * Unit tests for the Hyprland window provider. The socket itself needs a live
 * compositor, so what is covered here is everything that decides whether the
 * answer is right once the bytes arrive: which instance we talk to, and the two
 * corrections that turn `j/clients` into a front-to-back list of the windows
 * actually on screen.
 */
export {};
