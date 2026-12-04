Feature: Tearing off a sheet
  Anyone with a link can type on a sheet, and what is printed stays printed.
  When something on a sheet has to go, the owner of this Morkrum can tear the
  sheet off for everyone. Only a browser unlocked with the admin key on the
  /admin page shows the button.

  Scenario: Nobody else sees the tear off button
    Given Morton and Krum are in a new room
    Then Morton sees no tear off button
    And Krum sees no tear off button

  Scenario: Tearing off a sheet erases it for everyone
    Given Ilya, with the admin key, and Krum are in a new room
    When Krum types "buy cheap watches"
    And Ilya tears off the sheet
    Then Krum sees an empty sheet
    And Krum reads "sheet torn off"
    And Ilya sees an empty sheet
    When Baudot joins the room
    Then Baudot sees an empty sheet

  Scenario: Changing your mind keeps the sheet
    Given Ilya, with the admin key, and Krum are in a new room
    When Krum types "a keeper"
    And Ilya starts to tear off the sheet but keeps it
    Then Krum sees the sheet "a keeper"
    And Ilya sees a tear off button

  Scenario: A wrong key does not unlock the browser
    When Ilya unlocks the admin page with the key "guess"
    Then Ilya reads "That key is not right."
    And Ilya reads "This browser is locked."
