Feature: People in a room
  Nobody signs up. Everyone gets a colour and a name from teletype history,
  and can change the name.

  Scenario: Names come from teletype history
    Given Morton and Krum are in a new room
    Then Who's here shows "Morton (you)" and "Krum" to Morton
    And Who's here shows "Morton" and "Krum (you)" to Krum

  Scenario: Changing your name
    Given Morton and Krum are in a new room
    When Krum changes their name to "Ada"
    Then Who's here shows "Morton (you)" and "Ada" to Morton

  Scenario: Hovering a letter shows who typed it
    Given Morton and Krum are in a new room
    When Krum types "x"
    And Morton hovers over the letter "x"
    Then Morton sees the tooltip "Krum"
